import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { focusManager, InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { EventListener } from "../src/api/port.ts";
import { followLiveQueries } from "../src/live-queries.ts";
import { sessionListOptions } from "../src/session-list-queries.ts";

const session = (sessionId: string) => ({
  sessionId,
  tenantId: "tenant-a",
  principalId: "prn_1",
  hostId: "hst_1",
  boxId: "box_1",
  personaId: "per_1",
  repository: "tumpel/dashboard",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Trigger", triggerId: "trg_1", deliveryId: "delivery_1" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "a-model",
  state: "Idle",
  lastTurnId: "trn_1",
  lastTurnState: "Completed",
  lastTurnAt: "2026-11-21T12:00:00Z",
  lastTurn: {
    turnId: "trn_1",
    tenantId: "tenant-a",
    sessionId,
    boxId: "box_1",
    prompt: "Fix the bug.",
    lineCount: 3,
    state: "Completed",
    createdAt: 1,
    updatedAt: 2,
  },
  boxRetention: "Auto",
  createdAt: 1,
  updatedAt: 2,
});

test("the session list loads one page per read and a session event resets the loaded pages without per-session reads", {
  timeout: 15000,
}, async (t) => {
  const tenantSessions = Array.from({ length: 120 }, (_, index) => `ses_${String(index).padStart(3, "0")}`);
  const requests: string[] = [];
  const arrivals: { count: number; resolve: () => void }[] = [];
  const waitForRequests = (count: number): Promise<void> => {
    if (requests.length >= count) return Promise.resolve();
    return new Promise((resolve) => arrivals.push({ count, resolve }));
  };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    for (const arrival of arrivals.splice(0)) {
      if (requests.length >= arrival.count) arrival.resolve();
      else arrivals.push(arrival);
    }
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname.startsWith("/v1/sessions/ses_")) {
      const sessionId = url.pathname.slice("/v1/sessions/".length);
      response.end(
        JSON.stringify(
          sessionId === "ses_060" ? { ...session(sessionId), state: "Archived", updatedAt: 3 } : session(sessionId),
        ),
      );
      return;
    }
    const limit = Number(url.searchParams.get("limit"));
    const after = url.searchParams.get("after");
    const start = after === null ? 0 : tenantSessions.indexOf(after) + 1;
    response.end(JSON.stringify(tenantSessions.slice(start, start + limit).map(session)));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const api = createHttpApi(
    origin,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => assert.deepEqual(unrecognised, []),
  );

  const client = new QueryClient();
  const options = sessionListOptions(api, "tenant-a");
  const observer = new InfiniteQueryObserver(client, options);
  const firstPage = Promise.withResolvers<void>();
  const refetched = Promise.withResolvers<void>();
  const unsubscribe = observer.subscribe(({ data, error }) => {
    if (error !== null) firstPage.reject(error);
    if (data === undefined) return;
    firstPage.resolve();
    if (data.find((row) => row.sessionId === "ses_060")?.state === "Archived") refetched.resolve();
  });
  t.after(() => {
    unsubscribe();
    client.clear();
  });
  await firstPage.promise;
  assert.deepEqual(
    observer.getCurrentResult().data?.map((row) => row.sessionId),
    tenantSessions.slice(0, 50),
  );
  assert.deepEqual(requests, ["/v1/sessions?limit=50"]);

  const second = await observer.fetchNextPage();
  assert.deepEqual(
    second.data?.map((row) => row.sessionId),
    tenantSessions.slice(0, 100),
  );

  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [],
    {},
    () => assert.fail("live session read failed"),
  );
  t.after(() => {
    stop();
    focusManager.setFocused(undefined);
  });
  focusManager.setFocused(true);
  const events = await listener.promise;
  events.onReady();
  events.onEvent({
    event: "SessionArchived",
    eventId: 1,
    tenantId: "tenant-a",
    sessionId: "ses_060",
    createdAt: 3,
  });
  await waitForRequests(4);
  await refetched.promise;
  assert.deepEqual(requests, [
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
  ]);
  assert.equal(
    requests.some((request) => request.startsWith("/v1/sessions/ses_")),
    false,
  );
  stop();
  focusManager.setFocused(undefined);
});

test("the session list sends each chosen state as its own filter and pages each state by its own cursor", async (t) => {
  const stopped = Array.from({ length: 60 }, (_, index) => session(`ses_s${String(index).padStart(3, "0")}`));
  const suspended = Array.from({ length: 10 }, (_, index) => session(`ses_p${String(index).padStart(3, "0")}`));
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    const state = url.searchParams.get("state");
    const rows = state === "Stopped" ? stopped : state === "Suspended" ? suspended : [];
    const after = url.searchParams.get("after");
    const limit = Number(url.searchParams.get("limit"));
    const start = after === null ? 0 : rows.findIndex((row) => row.sessionId === after) + 1;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(rows.slice(start, start + limit)));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const api = createHttpApi(
    origin,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => assert.deepEqual(unrecognised, []),
  );

  const client = new QueryClient();
  t.after(() => client.clear());
  const options = sessionListOptions(api, "tenant-a", { states: ["Stopped", "Suspended"], hostId: "hst_1" });
  const observer = new InfiniteQueryObserver(client, options);
  const firstPage = Promise.withResolvers<void>();
  const unsubscribe = observer.subscribe(({ data, error }) => {
    if (error !== null) firstPage.reject(error);
    if (data !== undefined) firstPage.resolve();
  });
  t.after(() => unsubscribe());
  await firstPage.promise;

  assert.deepEqual([...requests].sort(), [
    "/v1/sessions?state=Stopped&hostId=hst_1&limit=50",
    "/v1/sessions?state=Suspended&hostId=hst_1&limit=50",
  ]);
  assert.deepEqual(
    observer.getCurrentResult().data?.map((row) => row.sessionId),
    [...stopped.slice(0, 50), ...suspended].map((row) => row.sessionId),
  );
  assert.equal(observer.getCurrentResult().hasNextPage, true);

  await observer.fetchNextPage();
  assert.deepEqual(requests.at(-1), "/v1/sessions?state=Stopped&hostId=hst_1&limit=50&after=ses_s049");
  assert.equal(observer.getCurrentResult().data?.length, 70);
  assert.equal(observer.getCurrentResult().hasNextPage, false);
});
