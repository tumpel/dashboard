import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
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

test("the session list loads every page on read and live events stay inside the per-tab read budget", {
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
  const options = sessionListOptions(api, "tenant-a", null);
  const observer = new QueryObserver(client, options);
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
    tenantSessions,
  );
  assert.deepEqual(requests, [
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50&after=ses_099",
  ]);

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
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50&after=ses_099",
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
  await waitForRequests(6);
  assert.deepEqual(sessionReads(), ["/v1/sessions/ses_009", "/v1/sessions/ses_010"]);

  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(8);
  assert.deepEqual(sessionReads(), [
    "/v1/sessions/ses_009",
    "/v1/sessions/ses_010",
    "/v1/sessions/ses_011",
    "/v1/sessions/ses_012",
  ]);

  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(9);
  assert.equal(sessionReads().length, 5);

  focusManager.setFocused(false);
  events.onReady();
  events.onReset();
  burst(20, 3);
  t.mock.timers.tick(2 * READ_WINDOW_MS);
  await waitForRequests(9);
  assert.deepEqual(requests, [
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50&after=ses_099",
    "/v1/sessions/ses_060",
    "/v1/sessions/ses_009",
    "/v1/sessions/ses_010",
    "/v1/sessions/ses_011",
    "/v1/sessions/ses_012",
    "/v1/sessions/ses_013",
  ]);

  t.mock.timers.tick(READ_WINDOW_MS);
  focusManager.setFocused(true);
  await waitForRequests(12);
  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(15);
  const expected = [
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50&after=ses_099",
    "/v1/sessions?limit=50&after=ses_099",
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

test("the session list pages to the end and returns sessions newest first in every state", async (t) => {
  const now = Date.now();
  const minute = 60_000;
  const day = 24 * 60 * minute;
  const ids = Array.from({ length: 120 }, (_, index) => `ses_${String(index).padStart(3, "0")}`);
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    const limit = Number(url.searchParams.get("limit"));
    const after = url.searchParams.get("after");
    const start = after === null ? 0 : ids.indexOf(after) + 1;
    const rows = ids.slice(start, start + limit).map((sessionId, offset) => {
      const index = start + offset;
      return {
        ...session(sessionId),
        state: index < 100 ? "Idle" : index % 2 === 0 ? "Stopped" : "Suspended",
        updatedAt: index < 100 ? now - 2 * day : now - (120 - index) * minute,
      };
    });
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

  const data = await client.fetchQuery(sessionListOptions(api, "tenant-a", null));

  assert.deepEqual(requests, [
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50&after=ses_099",
  ]);
  assert.equal(data.length, 120);
  assert.deepEqual(
    data.map((row) => row.sessionId),
    [...ids].reverse(),
  );
  assert.equal(data[0]?.state, "Suspended");
  assert.equal(data[1]?.state, "Stopped");
});
