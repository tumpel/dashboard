import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, mock, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { EventListener, Prebuild, TenantEvent } from "../src/api/port.ts";
import { followLiveQueries } from "../src/live-queries.ts";
import { prebuildKeys } from "../src/prebuild-rows.ts";

const READ_WINDOW_MS = 1_000;

before(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
});

after(() => {
  mock.timers.reset();
});

const REPO = "https://github.com/owner/repo";
const LIST_PATH = `/v1/prebuilds?repository=${encodeURIComponent(REPO)}`;

const digest = (seed: string): string => seed.repeat(64).slice(0, 64);

const prebuild = (inputDigest: string): Record<string, unknown> => ({
  prebuildId: "pbd_1",
  tenantId: "tenant-a",
  personaId: "prs_1",
  repository: REPO,
  inputDigest,
  guestImageDigest: digest("7c"),
  configSource: "RepositoryFile",
  status: { state: "Done", layerDigest: digest("3f"), layerSizeBytes: 1024, finishedAt: "2026-11-15T13:09:00+01:00" },
  startedAt: "2026-11-15T13:02:00+01:00",
  logUrl: "https://example.com/log",
  createdAt: 1,
  updatedAt: 1,
});

const prebuildDone = (eventId: number): TenantEvent => ({
  event: "PrebuildDone",
  eventId,
  tenantId: "tenant-a",
  createdAt: eventId,
  prebuildId: `pbd_${eventId}`,
  repository: REPO,
});

interface RequestLog {
  requests: string[];
  record: (path: string) => void;
  waitForRequests: (count: number) => Promise<void>;
}

const requestLog = (): RequestLog => {
  const requests: string[] = [];
  const arrivals: { count: number; resolve: () => void }[] = [];
  return {
    requests,
    record: (path: string): void => {
      requests.push(path);
      for (const arrival of arrivals.splice(0)) {
        if (requests.length >= arrival.count) arrival.resolve();
        else arrivals.push(arrival);
      }
    },
    waitForRequests: (count: number): Promise<void> => {
      if (requests.length >= count) return Promise.resolve();
      return new Promise((resolve) => arrivals.push({ count, resolve }));
    },
  };
};

const flush = async (): Promise<void> => {
  await setImmediate();
  await setImmediate();
  await setImmediate();
};
test("two prebuild events in one second start at most two reads, and an in-flight read still updates the cache", async (t) => {
  const log = requestLog();
  let latestReads = 0;
  const held = Promise.withResolvers<void>();
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    log.record(url.pathname + url.search);
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname === "/v1/prebuilds/latest") {
      latestReads += 1;
      const body = JSON.stringify([
        prebuild(latestReads === 1 ? digest("a") : latestReads === 2 ? digest("b") : digest("c")),
      ]);
      if (latestReads === 2) {
        void held.promise.then(() => response.end(body));
        return;
      }
      response.end(body);
      return;
    }
    response.end(JSON.stringify([prebuild(digest("a"))]));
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
  const latest = {
    queryKey: prebuildKeys.latest("tenant-a"),
    queryFn: () => api.listLatestPrebuilds(),
    staleTime: Infinity,
  };
  const repository = {
    queryKey: prebuildKeys.list("tenant-a", REPO),
    queryFn: () => api.listPrebuilds(REPO),
    staleTime: Infinity,
  };
  await client.fetchQuery(latest);
  await client.fetchQuery(repository);
  const updatedToB = Promise.withResolvers<void>();
  const observers = [latest, repository].map((option) => {
    const observer = new QueryObserver<Prebuild[]>(client, option);
    return observer.subscribe(({ data }) => {
      if (option === latest && data?.[0]?.inputDigest === digest("b")) updatedToB.resolve();
    });
  });
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [{ queryKey: prebuildKeys.all("tenant-a") }],
    {},
    () => assert.fail("a tenant event reported a failure"),
  );
  t.after(() => {
    stop();
    for (const off of observers) off();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(true);
  const events = await listener.promise;
  events.onEvent(prebuildDone(1));
  await log.waitForRequests(4);
  await flush();
  assert.deepEqual(log.requests, ["/v1/prebuilds/latest", LIST_PATH, "/v1/prebuilds/latest", LIST_PATH]);

  events.onEvent(prebuildDone(2));
  await flush();
  assert.deepEqual(log.requests, ["/v1/prebuilds/latest", LIST_PATH, "/v1/prebuilds/latest", LIST_PATH]);

  held.resolve();
  await updatedToB.promise;
  assert.equal(
    client.getQueryData<Awaited<ReturnType<typeof api.listLatestPrebuilds>>>(latest.queryKey)?.[0]?.inputDigest,
    digest("b"),
  );

  mock.timers.tick(READ_WINDOW_MS);
  await log.waitForRequests(6);
  await flush();
  assert.deepEqual(log.requests, [
    "/v1/prebuilds/latest",
    LIST_PATH,
    "/v1/prebuilds/latest",
    LIST_PATH,
    "/v1/prebuilds/latest",
    LIST_PATH,
  ]);
});

test("a stream reconnect starts two requests in the first window and the remaining one in the next window", async (t) => {
  const log = requestLog();
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    log.record(url.pathname + url.search);
    response.writeHead(200, { "content-type": "application/json" });
    response.end("[]");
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

  const repos = [
    "https://github.com/owner/repo-a",
    "https://github.com/owner/repo-b",
    "https://github.com/owner/repo-c",
  ];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const options = repos.map((repo) => ({
    queryKey: prebuildKeys.list("tenant-a", repo),
    queryFn: () => api.listPrebuilds(repo),
    staleTime: Infinity,
  }));
  for (const option of options) await client.fetchQuery(option);
  const initial = log.requests.length;
  const unsubscribe = options.map((option) => new QueryObserver(client, option).subscribe(() => undefined));
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [{ queryKey: prebuildKeys.all("tenant-a") }],
    {},
    () => assert.fail("a tenant event reported a failure"),
  );
  t.after(() => {
    stop();
    for (const off of unsubscribe) off();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(true);
  (await listener.promise).onReady();
  await log.waitForRequests(initial + 2);
  await flush();
  assert.deepEqual(
    log.requests.slice(initial),
    repos.slice(0, 2).map((repo) => `/v1/prebuilds?repository=${encodeURIComponent(repo)}`),
  );

  mock.timers.tick(READ_WINDOW_MS);
  await log.waitForRequests(initial + 3);
  await flush();
  assert.deepEqual(
    log.requests.slice(initial),
    repos.map((repo) => `/v1/prebuilds?repository=${encodeURIComponent(repo)}`),
  );
});
