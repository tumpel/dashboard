import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { focusManager, InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { EventListener, Session } from "../src/api/port.ts";
import { followLiveQueries } from "../src/live-queries.ts";
import { reachedToday, sessionListOptions, startOfToday } from "../src/session-list.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const session = (sessionId: string, createdAt: number): Session => ({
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
  createdAt,
  updatedAt: createdAt,
});

const server = (
  t: import("node:test").TestContext,
  sessions: { sessionId: string; createdAt: number }[],
  requests: string[],
  gate?: (url: URL) => Promise<void> | undefined,
) => {
  const http = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    await gate?.(url);
    response.writeHead(200, { "content-type": "application/json" });
    const state = url.searchParams.get("state");
    const rows = state === null ? sessions : sessions.filter(() => state === "Stopped");
    const after = url.searchParams.get("after");
    const limit = Number(url.searchParams.get("limit"));
    const start = after === null ? 0 : rows.findIndex((row) => row.sessionId === after) + 1;
    response.end(JSON.stringify(rows.slice(start, start + limit).map((row) => session(row.sessionId, row.createdAt))));
  });
  return new Promise<string>((resolve) => {
    http.listen(0, "127.0.0.1", () => {
      t.after(() => new Promise<void>((done) => http.close(() => done())));
      resolve(`http://127.0.0.1:${(http.address() as AddressInfo).port}`);
    });
  });
};

const apiAt = (origin: string) =>
  createHttpApi(
    origin,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => assert.deepEqual(unrecognised, []),
  );

const observe = async (client: QueryClient, options: ReturnType<typeof sessionListOptions>) => {
  const observer = new InfiniteQueryObserver(client, options);
  const firstPage = Promise.withResolvers<void>();
  const unsubscribe = observer.subscribe(({ data, error }) => {
    if (error !== null) firstPage.reject(error);
    if (data !== undefined) firstPage.resolve();
  });
  await firstPage.promise;
  return { observer, unsubscribe };
};

test("the session list sends the chosen filters as sessions.list parameters, one request per page", async (t) => {
  const now = Date.now();
  const sessions = Array.from({ length: 120 }, (_, index) => ({
    sessionId: `ses_${String(index).padStart(3, "0")}`,
    createdAt: now - (120 - index) * DAY_MS,
  }));
  const requests: string[] = [];
  const api = apiAt(await server(t, sessions, requests));
  const client = new QueryClient();
  t.after(() => client.clear());

  const { observer, unsubscribe } = await observe(
    client,
    sessionListOptions(api, "tenant-a", {
      state: "Stopped",
      hostId: "hst_1",
      triggerId: null,
      personaId: null,
      tag: ["zeta", "alpha", "zeta"],
    }),
  );
  t.after(() => unsubscribe());

  assert.deepEqual(requests, ["/v1/sessions?state=Stopped&hostId=hst_1&tag=alpha&tag=zeta&limit=50"]);
  assert.deepEqual(
    observer.getCurrentResult().data?.map((row) => row.sessionId),
    sessions
      .slice(0, 50)
      .map((row) => row.sessionId)
      .reverse(),
  );

  await observer.fetchNextPage();
  assert.deepEqual(
    requests.at(-1),
    "/v1/sessions?state=Stopped&hostId=hst_1&tag=alpha&tag=zeta&limit=50&after=ses_049",
  );
  assert.equal(observer.getCurrentResult().data?.length, 100);
  assert.equal(observer.getCurrentResult().data?.[0]?.sessionId, "ses_099");
  assert.equal(observer.getCurrentResult().hasNextPage, true);

  await observer.fetchNextPage();
  assert.equal(observer.getCurrentResult().hasNextPage, false);
});

test("the session list pages forward until the loaded list includes today's sessions", async (t) => {
  const now = Date.now();
  const sessions = [
    ...Array.from({ length: 100 }, (_, index) => ({
      sessionId: `ses_${String(index).padStart(3, "0")}`,
      createdAt: now - (101 - index) * DAY_MS,
    })),
    { sessionId: "ses_today", createdAt: now },
  ];
  const requests: string[] = [];
  const api = apiAt(await server(t, sessions, requests));
  const client = new QueryClient();
  t.after(() => client.clear());

  const { observer, unsubscribe } = await observe(
    client,
    sessionListOptions(api, "tenant-a", { state: null, hostId: null, triggerId: null, personaId: null }),
  );
  t.after(() => unsubscribe());

  while (!reachedToday(observer.getCurrentResult().data ?? [], now) && observer.getCurrentResult().hasNextPage) {
    await observer.fetchNextPage();
  }

  assert.deepEqual(requests, [
    "/v1/sessions?limit=50",
    "/v1/sessions?limit=50&after=ses_049",
    "/v1/sessions?limit=50&after=ses_099",
  ]);
  const data = observer.getCurrentResult().data ?? [];
  assert.equal(data[0]?.sessionId, "ses_today");
  assert.equal(reachedToday(data, now), true);
});

test("invalid tags from the URL are left out of the applied URL and the query stays intact", async (t) => {
  const now = Date.now();
  const sessions = [{ sessionId: "ses_000", createdAt: now }];
  const requests: string[] = [];
  const api = apiAt(await server(t, sessions, requests));
  const client = new QueryClient();
  t.after(() => client.clear());

  const options = sessionListOptions(api, "tenant-a", { tag: ["release", "HasUppercase"] });
  assert.deepEqual(options.queryKey.at(-1), {
    state: null,
    hostId: null,
    triggerId: null,
    personaId: null,
    tag: ["release"],
  });

  const { observer, unsubscribe } = await observe(client, options);
  t.after(() => unsubscribe());

  assert.deepEqual(requests, ["/v1/sessions?tag=release&limit=50"]);
  assert.deepEqual(
    observer.getCurrentResult().data?.map((row) => row.sessionId),
    ["ses_000"],
  );
});

test("duplicate tags from the URL count once towards the tag limit", async (t) => {
  const now = Date.now();
  const sessions = [{ sessionId: "ses_000", createdAt: now }];
  const requests: string[] = [];
  const api = apiAt(await server(t, sessions, requests));
  const client = new QueryClient();
  t.after(() => client.clear());

  const options = sessionListOptions(api, "tenant-a", { tag: Array.from({ length: 17 }, () => "release") });
  assert.deepEqual(options.queryKey.at(-1), {
    state: null,
    hostId: null,
    triggerId: null,
    personaId: null,
    tag: ["release"],
  });

  const { observer, unsubscribe } = await observe(client, options);
  t.after(() => unsubscribe());

  assert.deepEqual(requests, ["/v1/sessions?tag=release&limit=50"]);
  assert.deepEqual(
    observer.getCurrentResult().data?.map((row) => row.sessionId),
    ["ses_000"],
  );
});

test("startOfToday is midnight local and reachedToday compares session start times against it", () => {
  const now = Date.parse("2026-12-16T15:30:00+01:00");
  const start = startOfToday(now);
  assert.equal(new Date(start).getHours(), 0);
  assert.equal(new Date(start).getMinutes(), 0);
  assert.ok(start <= now && now - start < DAY_MS);
  const old = [session("ses_old", start - 1)];
  const fresh = [session("ses_new", start)];
  assert.equal(reachedToday(old, now), false);
  assert.equal(reachedToday(fresh, now), true);
  assert.equal(reachedToday([], now), false);
});

test("a session event refreshes the loaded session list pages without per-session reads", {
  timeout: 15000,
}, async (t) => {
  const now = Date.now();
  const archived = { sessionId: "ses_060", createdAt: now - 60 * DAY_MS };
  const sessions = Array.from({ length: 120 }, (_, index) => ({
    sessionId: `ses_${String(index).padStart(3, "0")}`,
    createdAt: now - (120 - index) * DAY_MS,
  })).filter((row) => row.sessionId !== archived.sessionId);
  const requests: string[] = [];
  const api = apiAt(await server(t, sessions, requests));
  const client = new QueryClient();
  t.after(() => client.clear());

  const { observer, unsubscribe } = await observe(client, sessionListOptions(api, "tenant-a"));
  t.after(() => unsubscribe());
  await observer.fetchNextPage();
  assert.equal(observer.getCurrentResult().data?.length, 100);

  const archivedShown = Promise.withResolvers<void>();
  const unsubscribeShown = observer.subscribe(({ data }) => {
    if (data?.some((row) => row.sessionId === archived.sessionId)) archivedShown.resolve();
  });
  t.after(() => unsubscribeShown());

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
  sessions.splice(60, 0, archived);
  events.onEvent({
    event: "SessionArchived",
    eventId: 1,
    tenantId: "tenant-a",
    sessionId: archived.sessionId,
    createdAt: 3,
  });
  await archivedShown.promise;
  assert.equal(observer.getCurrentResult().data?.length, 100);
  assert.equal(
    requests.some((request) => request.startsWith("/v1/sessions/ses_")),
    false,
  );
});

test("a session event arriving while the next page is in flight lets it finish before one refresh", {
  timeout: 15000,
}, async (t) => {
  const now = Date.now();
  const sessions = Array.from({ length: 120 }, (_, index) => ({
    sessionId: `ses_${String(index).padStart(3, "0")}`,
    createdAt: now - (120 - index) * DAY_MS,
  }));
  const requests: string[] = [];
  let holdNextPage = true;
  const releaseNextPage = Promise.withResolvers<void>();
  const refreshed = Promise.withResolvers<void>();
  t.after(() => releaseNextPage.resolve());
  const api = apiAt(
    await server(t, sessions, requests, (url) => {
      if (requests.length >= 4) refreshed.resolve();
      if (holdNextPage && url.searchParams.get("after") !== null) {
        holdNextPage = false;
        return releaseNextPage.promise;
      }
      return undefined;
    }),
  );
  const client = new QueryClient();
  t.after(() => client.clear());

  const { observer, unsubscribe } = await observe(client, sessionListOptions(api, "tenant-a"));
  t.after(() => unsubscribe());
  assert.deepEqual(requests, ["/v1/sessions?limit=50"]);

  const nextPage = observer.fetchNextPage();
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
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(requests, ["/v1/sessions?limit=50", "/v1/sessions?limit=50&after=ses_049"]);

  releaseNextPage.resolve();
  await nextPage;
  assert.equal(observer.getCurrentResult().data?.length, 100);
  await refreshed.promise;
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
});
