import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { EventListener, Prebuild, TenantEvent } from "../src/api/port.ts";
import { followLiveQueries } from "../src/live-queries.ts";
import { mistralSignInKey } from "../src/mistral-sign-in.ts";
import { readStepNotices, type StepNoticeFeed, stepNoticesKey } from "../src/step-notices.ts";

const READ_WINDOW_MS = 1_000;

const digest = (seed: string): string => seed.repeat(64).slice(0, 64);

const prebuild = (prebuildId: string, repository: string): Prebuild => ({
  prebuildId,
  tenantId: "tenant-a",
  personaId: "prs_placeholder01",
  repository,
  inputDigest: digest("3f9a1c"),
  guestImageDigest: digest("7c"),
  configSource: "RepositoryFile",
  status: { state: "Building" },
  startedAt: "2026-11-15T14:01:00+01:00",
  logUrl: `https://github.com/owner/${prebuildId}/actions/runs/1`,
  startedBy: { kind: "Person", principalId: "prn_1" },
  createdAt: Date.parse("2026-11-15T14:01:00+01:00"),
  updatedAt: Date.parse("2026-11-15T14:01:00+01:00"),
});

test("a hidden tab marks event queries and reads them only when it becomes visible", async (t) => {
  const client = new QueryClient();
  let reads = 0;
  const options = { queryKey: ["sessions"], queryFn: async () => ++reads, staleTime: Infinity };
  await client.fetchQuery(options);
  const refreshed = Promise.withResolvers<number>();
  const observer = new QueryObserver(client, options);
  const unsubscribe = observer.subscribe(({ data }) => {
    if (data === 2) refreshed.resolve(data);
  });
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [{ queryKey: options.queryKey }],
    {},
    () => assert.fail("a tenant event reported a failure"),
  );
  t.after(() => {
    stop();
    unsubscribe();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(false);
  (await listener.promise).onEvent({
    event: "TurnStarted",
    eventId: 1,
    tenantId: "tenant-a",
    sessionId: "ses_1",
    turnId: "trn_1",
    createdAt: 1,
  });
  await setImmediate();
  assert.equal(reads, 1);
  assert.equal(client.getQueryState(options.queryKey)?.isInvalidated, true);

  focusManager.setFocused(true);
  assert.equal(await refreshed.promise, 2);
  assert.equal(reads, 2);
});

test("a failed tab refetches an active query on focus without an event", async (t) => {
  const client = new QueryClient();
  let stored = "before";
  const options = { queryKey: ["sessions"], queryFn: async () => stored, staleTime: Infinity };
  await client.fetchQuery(options);
  const updated = Promise.withResolvers<string>();
  const observer = new QueryObserver(client, options);
  const unsubscribe = observer.subscribe(({ data }) => {
    if (data === "after") updated.resolve(data);
  });
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => assert.fail("the failed tab received an event"),
    {},
    () => undefined,
  );
  t.after(() => {
    stop();
    unsubscribe();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(false);
  (await listener.promise).onFailed();
  stored = "after";
  assert.equal(client.getQueryData(options.queryKey), "before");
  assert.equal(client.getQueryState(options.queryKey)?.isInvalidated, false);

  focusManager.setFocused(true);
  assert.equal(await updated.promise, "after");
});

test("two prebuild events keep an admitted read running and refresh it once it settles", {
  timeout: 15000,
}, async (t) => {
  const repository = "https://github.com/owner/repo";
  const repositoryRequest = `/v1/prebuilds?repository=${encodeURIComponent(repository)}`;
  const requests: string[] = [];
  const arrivals: { count: number; resolve: () => void }[] = [];
  const waitForRequests = (count: number): Promise<void> => {
    if (requests.length >= count) return Promise.resolve();
    return new Promise((resolve) => arrivals.push({ count, resolve }));
  };
  let releaseHeld: (() => void) | undefined;
  let latestServed = 0;
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    for (const arrival of arrivals.splice(0)) {
      if (requests.length >= arrival.count) arrival.resolve();
      else arrivals.push(arrival);
    }
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname === "/v1/prebuilds/latest") {
      latestServed += 1;
      const body = JSON.stringify({ items: [prebuild(`pbd_latest_${latestServed}`, repository)], nextCursor: null });
      if (latestServed === 2) {
        const held = new Promise<void>((resolve) => {
          releaseHeld = resolve;
        });
        void held.then(() => response.end(body));
        return;
      }
      response.end(body);
      return;
    }
    response.end(
      JSON.stringify({
        items: [prebuild("pbd_repo_1", url.searchParams.get("repository") ?? repository)],
        nextCursor: null,
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    releaseHeld?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const api = createHttpApi(
    origin,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => assert.deepEqual(unrecognised, []),
  );
  const client = new QueryClient();
  const prebuilds = ["tenant-a", "prebuilds"] as const;
  const latest = {
    queryKey: [...prebuilds, "latest"],
    queryFn: () => api.listLatestPrebuilds(),
    staleTime: Number.POSITIVE_INFINITY,
  };
  const repositoryQuery = {
    queryKey: [...prebuilds, "repository", repository],
    queryFn: () => api.listPrebuilds(repository),
    staleTime: Number.POSITIVE_INFINITY,
  };
  await client.fetchQuery(latest);
  await client.fetchQuery(repositoryQuery);
  const latestObserver = new QueryObserver(client, latest);
  const latestUpdated = Promise.withResolvers<void>();
  const unsubscribe = [
    latestObserver.subscribe(({ data }) => {
      if (data?.[0]?.prebuildId === "pbd_latest_2") latestUpdated.resolve();
    }),
    new QueryObserver(client, repositoryQuery).subscribe(() => undefined),
  ];
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [{ queryKey: prebuilds }],
    {},
    () => assert.fail("a tenant event reported a failure"),
  );
  t.after(() => {
    stop();
    for (const off of unsubscribe) off();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(true);
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_800_000_000_000 });
  const events = await listener.promise;
  const prebuildDone = (eventId: number): TenantEvent => ({
    event: "PrebuildDone",
    eventId,
    tenantId: "tenant-a",
    createdAt: eventId,
    prebuildId: `pbd_event_${eventId}`,
    repository,
  });
  events.onEvent(prebuildDone(1));
  await waitForRequests(4);
  assert.deepEqual(requests.slice(2), ["/v1/prebuilds/latest", repositoryRequest]);
  events.onEvent(prebuildDone(2));
  releaseHeld?.();
  await latestUpdated.promise;
  assert.equal(latestObserver.getCurrentResult().data?.[0]?.prebuildId, "pbd_latest_2");
  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(6);
  assert.deepEqual(requests.slice(4), ["/v1/prebuilds/latest", repositoryRequest]);
});

test("a stream reconnect reads active queries through the budget instead of all at once", {
  timeout: 15000,
}, async (t) => {
  const repositories = [
    "https://github.com/owner/alpha",
    "https://github.com/owner/beta",
    "https://github.com/owner/gamma",
  ];
  const repositoryRequests = repositories.map((repo) => `/v1/prebuilds?repository=${encodeURIComponent(repo)}`);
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
    response.end(
      JSON.stringify({ items: [prebuild("pbd_repo_1", url.searchParams.get("repository") ?? "")], nextCursor: null }),
    );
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
  const prebuilds = ["tenant-a", "prebuilds"] as const;
  const options = repositories.map((repository) => ({
    queryKey: [...prebuilds, "repository", repository],
    queryFn: () => api.listPrebuilds(repository),
    staleTime: Number.POSITIVE_INFINITY,
  }));
  for (const option of options) await client.fetchQuery(option);
  const unsubscribe = options.map((option) => new QueryObserver(client, option).subscribe(() => undefined));
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [],
    { queryKey: prebuilds },
    () => undefined,
  );
  t.after(() => {
    stop();
    for (const off of unsubscribe) off();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(true);
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_800_000_000_000 });
  const events = await listener.promise;
  events.onReady();
  await waitForRequests(5);
  assert.deepEqual(requests.slice(3), repositoryRequests.slice(0, 2));
  t.mock.timers.tick(READ_WINDOW_MS);
  await waitForRequests(6);
  assert.deepEqual(requests.slice(3), repositoryRequests);
});

test("event recovery never reads a closed Mistral sign-in or retries a failed sign-in read", async (t) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const reads: string[] = [];
  const hosts = { queryKey: ["tenant-a", "hosts"], queryFn: async () => reads.push("hosts"), staleTime: Infinity };
  const closed = {
    queryKey: mistralSignInKey("tenant-a", "msi_closed"),
    queryFn: async () => reads.push("msi_closed"),
    staleTime: Infinity,
  };
  const failing = {
    queryKey: mistralSignInKey("tenant-a", "msi_failed"),
    queryFn: async (): Promise<number> => {
      reads.push("msi_failed");
      throw new Error("The read failed.");
    },
    staleTime: Infinity,
  };
  await client.fetchQuery(hosts);
  await client.fetchQuery(closed);
  await client.fetchQuery(failing).catch(() => undefined);
  const hostsObserver = new QueryObserver(client, hosts);
  const failingObserver = new QueryObserver(client, failing);
  const unsubscribe = [hostsObserver.subscribe(() => undefined), failingObserver.subscribe(() => undefined)];
  reads.length = 0;
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [],
    { queryKey: ["tenant-a"] },
    () => undefined,
  );
  t.after(() => {
    stop();
    for (const off of unsubscribe) off();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(true);
  const events = await listener.promise;
  events.onReset();
  events.onReady();
  events.onGap();
  events.onFailed(() => undefined);
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await setImmediate();
  await setImmediate();
  assert.ok(reads.includes("hosts"));
  assert.deepEqual(
    reads.filter((read) => read !== "hosts"),
    [],
  );
});

test("a reset reads a missed step notice from the cached cursor", async (t) => {
  const requests: string[] = [];
  const notices = [1];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    const after = Number(url.searchParams.get("afterEventId"));
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        events: notices
          .filter((eventId) => eventId > after)
          .map((eventId) => ({
            event: "SessionStepScheduled",
            eventId,
            tenantId: "tenant-a",
            createdAt: eventId,
            sessionId: "ses_a",
            step: "Suspend",
            dueAt: "2026-12-20T10:00:00Z",
          })),
        lastEventId: Math.max(after, ...notices),
      }),
    );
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
  const queryKey = stepNoticesKey("tenant-a", "ses_a");
  const options = {
    queryKey,
    queryFn: () => readStepNotices(api.listEvents, "ses_a", client.getQueryData<StepNoticeFeed>(queryKey)),
    staleTime: Number.POSITIVE_INFINITY,
  };
  await client.fetchQuery(options);
  assert.deepEqual(
    client.getQueryData<StepNoticeFeed>(queryKey)?.notices.map((notice) => notice.eventId),
    [1],
  );
  const seen = Promise.withResolvers<void>();
  const unsubscribe = new QueryObserver(client, options).subscribe((result) => {
    if (result.data?.notices.length === 2) seen.resolve();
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
    { queryKey: ["tenant-a"] },
    () => undefined,
  );
  t.after(() => {
    stop();
    unsubscribe();
    focusManager.setFocused(undefined);
  });
  focusManager.setFocused(true);
  const events = await listener.promise;
  notices.push(2);
  requests.length = 0;
  events.onReset();
  await seen.promise;
  assert.equal(requests[0]?.includes("afterEventId=1"), true);
  assert.deepEqual(
    client.getQueryData<StepNoticeFeed>(queryKey)?.notices.map((notice) => notice.eventId),
    [1, 2],
  );
});
