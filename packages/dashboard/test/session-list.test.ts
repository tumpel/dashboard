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

test("mounting the session list loads one page and a live event reads only its changed session", {
  timeout: 5000,
}, async (t) => {
  const tenantSessions = Array.from({ length: 120 }, (_, index) => `ses_${String(index).padStart(3, "0")}`);
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname === "/v1/sessions/ses_060") {
      response.end(JSON.stringify({ ...session("ses_060"), state: "Archived", updatedAt: 3 }));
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
  const options = sessionListOptions(api, "tenant-a", null);
  const observer = new InfiniteQueryObserver(client, options);
  const firstPage = Promise.withResolvers<void>();
  const patched = Promise.withResolvers<void>();
  const unsubscribe = observer.subscribe(({ data, error }) => {
    if (error !== null) firstPage.reject(error);
    if (data === undefined) return;
    firstPage.resolve();
    if (data.find((row) => row.sessionId === "ses_060")?.state === "Archived") patched.resolve();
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
    api.getSession,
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
  await patched.promise;
  assert.deepEqual(requests, ["/v1/sessions?limit=50", "/v1/sessions?limit=50&after=ses_049", "/v1/sessions/ses_060"]);
});

test("a burst of session events reads the changed session once per cooldown, not once per event", {
  timeout: 15000,
}, async (t) => {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname.startsWith("/v1/sessions/")) {
      response.end(JSON.stringify(session(url.pathname.slice("/v1/sessions/".length))));
      return;
    }
    response.end(JSON.stringify([session("ses_001")]));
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

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new InfiniteQueryObserver(client, sessionListOptions(api, "tenant-a", null));
  const unsubscribe = observer.subscribe(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 100));
  t.after(() => {
    unsubscribe();
    client.clear();
    focusManager.setFocused(undefined);
  });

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
    api.getSession,
  );
  t.after(() => stop());
  focusManager.setFocused(true);
  const events = await listener.promise;
  events.onReady();
  requests.length = 0;

  const burstEvent = (eventId: number) =>
    events.onEvent(
      eventId % 2 === 0
        ? {
            event: "SessionIdle",
            eventId,
            tenantId: "tenant-a",
            sessionId: "ses_001",
            turnId: "trn_1",
            createdAt: eventId,
          }
        : {
            event: "TurnStarted",
            eventId,
            tenantId: "tenant-a",
            sessionId: "ses_001",
            turnId: "trn_1",
            createdAt: eventId,
          },
    );
  for (let eventId = 1; eventId <= 8; eventId++) {
    burstEvent(eventId);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  const readsDuringBurst = requests.filter((request) => request === "/v1/sessions/ses_001").length;
  assert.equal(readsDuringBurst, 1);

  await new Promise((resolve) => setTimeout(resolve, 2_500));
  const readsAfterCooldown = requests.filter((request) => request === "/v1/sessions/ses_001").length;
  assert.equal(readsAfterCooldown, 2);

  focusManager.setFocused(false);
  for (let eventId = 20; eventId <= 24; eventId++) {
    burstEvent(eventId);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await new Promise((resolve) => setTimeout(resolve, 2_500));
  const readsWhileHidden = requests.filter((request) => request === "/v1/sessions/ses_001").length;
  assert.equal(readsWhileHidden, 2);
});
