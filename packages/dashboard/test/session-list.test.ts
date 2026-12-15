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

const READ_WINDOW_MS = 1_000;

test("the session list loads one page per read and live events stay inside the per-tab read budget", {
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
  assert.deepEqual(requests, ["/v1/sessions?order=newest&limit=50"]);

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
  assert.deepEqual(requests, [
    "/v1/sessions?order=newest&limit=50",
    "/v1/sessions?order=newest&limit=50&after=ses_049",
    "/v1/sessions/ses_060",
  ]);

  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() + READ_WINDOW_MS });
  const sessionReads = (): string[] =>
    requests.filter((request) => request.startsWith("/v1/sessions/ses_") && request !== "/v1/sessions/ses_060");
  const burst = (firstEventId: number, count: number): void => {
    for (let index = 0; index < count; index++) {
      events.onEvent({
        event: "SessionIdle",
        eventId: firstEventId + index,
        tenantId: "tenant-a",
        sessionId: `ses_${String(firstEventId + index - 1).padStart(3, "0")}`,
        turnId: "trn_1",
        createdAt: Date.now(),
      });
    }
  };

  burst(10, 5);
  await waitForRequests(5);
  assert.deepEqual(sessionReads(), ["/v1/sessions/ses_009", "/v1/sessions/ses_010"]);

  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(7);
  assert.deepEqual(sessionReads(), [
    "/v1/sessions/ses_009",
    "/v1/sessions/ses_010",
    "/v1/sessions/ses_011",
    "/v1/sessions/ses_012",
  ]);

  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(8);
  assert.equal(sessionReads().length, 5);

  focusManager.setFocused(false);
  events.onReady();
  events.onReset();
  burst(20, 3);
  t.mock.timers.tick(2 * READ_WINDOW_MS);
  await waitForRequests(8);
  assert.deepEqual(requests, [
    "/v1/sessions?order=newest&limit=50",
    "/v1/sessions?order=newest&limit=50&after=ses_049",
    "/v1/sessions/ses_060",
    "/v1/sessions/ses_009",
    "/v1/sessions/ses_010",
    "/v1/sessions/ses_011",
    "/v1/sessions/ses_012",
    "/v1/sessions/ses_013",
  ]);

  t.mock.timers.tick(READ_WINDOW_MS);
  focusManager.setFocused(true);
  await waitForRequests(10);
  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(12);
  const expected = [
    "/v1/sessions?order=newest&limit=50",
    "/v1/sessions?order=newest&limit=50",
    "/v1/sessions?order=newest&limit=50&after=ses_049",
    "/v1/sessions/ses_009",
    "/v1/sessions/ses_010",
    "/v1/sessions/ses_011",
    "/v1/sessions/ses_012",
    "/v1/sessions/ses_013",
    "/v1/sessions/ses_019",
    "/v1/sessions/ses_020",
    "/v1/sessions/ses_021",
    "/v1/sessions/ses_060",
  ];
  assert.deepEqual([...requests].sort(), [...expected].sort());
  stop();
  focusManager.setFocused(undefined);
});

test("the session list asks the API for newest first with the filters and pages by cursor without re-sorting", async (t) => {
  const ids = Array.from({ length: 120 }, (_, index) => `ses_${String(index).padStart(3, "0")}`);
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    const limit = Number(url.searchParams.get("limit"));
    const after = url.searchParams.get("after");
    const start = after === null ? 0 : ids.indexOf(after) + 1;
    const rows = ids.slice(start, start + limit).map((sessionId, offset) => ({
      ...session(sessionId),
      updatedAt: (start + offset) * 1000,
    }));
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(rows));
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
  const options = sessionListOptions(api, "tenant-a", {
    state: ["Stopped", "Suspended"],
    hostId: "hst_1",
    triggerId: null,
    personaId: null,
    q: "bug",
  });
  const observer = new InfiniteQueryObserver(client, options);
  const firstPage = Promise.withResolvers<void>();
  const unsubscribe = observer.subscribe(({ data, error }) => {
    if (error !== null) firstPage.reject(error);
    if (data !== undefined) firstPage.resolve();
  });
  t.after(() => unsubscribe());
  await firstPage.promise;

  const firstUrl = new URL(`http://127.0.0.1${requests[0] ?? ""}`);
  assert.equal(firstUrl.searchParams.get("order"), "newest");
  const stateParam = firstUrl.searchParams.getAll("state").join(",");
  assert.ok(stateParam.includes("Stopped") && stateParam.includes("Suspended"));
  assert.equal(firstUrl.searchParams.get("hostId"), "hst_1");
  assert.equal(firstUrl.searchParams.get("q"), "bug");
  assert.equal(firstUrl.searchParams.get("limit"), "50");

  const first = observer.getCurrentResult().data?.map((row) => row.sessionId);
  assert.deepEqual(first, ids.slice(0, 50));
  await observer.fetchNextPage();
  const second = observer.getCurrentResult().data?.map((row) => row.sessionId);
  assert.deepEqual(second, ids.slice(0, 100));
  await observer.fetchNextPage();
  const thirdUrl = new URL(`http://127.0.0.1${requests[2] ?? ""}`);
  assert.equal(thirdUrl.searchParams.get("after"), "ses_099");
  assert.equal(thirdUrl.searchParams.get("order"), "newest");
  assert.equal(observer.getCurrentResult().data?.length, 120);
});
