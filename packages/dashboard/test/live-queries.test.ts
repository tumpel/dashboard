import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import type { EventListener, TenantEvent } from "../src/api/port.ts";
import { followLiveQueries } from "../src/live-queries.ts";
import { mistralSignInKey } from "../src/mistral-sign-in.ts";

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

test("two prebuild events in one second start at most two reads for the latest and repository queries", async (t) => {
  const client = new QueryClient();
  let reads = 0;
  const latest = {
    queryKey: ["tenant-a", "prebuilds", "latest"],
    queryFn: async () => ++reads,
    staleTime: Infinity,
  };
  const repository = {
    queryKey: ["tenant-a", "prebuilds", "repository", "owner/repo"],
    queryFn: async () => ++reads,
    staleTime: Infinity,
  };
  await client.fetchQuery(latest);
  await client.fetchQuery(repository);
  reads = 0;
  const observers = [new QueryObserver(client, latest), new QueryObserver(client, repository)];
  const unsubscribe = observers.map((observer) => observer.subscribe(() => undefined));
  const listener = Promise.withResolvers<EventListener>();
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (events) => {
      listener.resolve(events);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
    () => [{ queryKey: ["tenant-a", "prebuilds"] }],
    {},
    () => assert.fail("a tenant event reported a failure"),
  );
  t.after(() => {
    stop();
    for (const off of unsubscribe) off();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(true);
  const events = await listener.promise;
  const prebuildDone = (eventId: number): TenantEvent => ({
    event: "PrebuildDone",
    eventId,
    tenantId: "tenant-a",
    createdAt: eventId,
    prebuildId: `pbd_${eventId}`,
    repository: "https://github.com/owner/repo",
  });
  events.onEvent(prebuildDone(1));
  events.onEvent(prebuildDone(2));
  await setImmediate();
  await setImmediate();
  await setImmediate();
  assert.equal(reads, 2);
});

test("a stream reconnect reads active queries through the budget instead of all at once", async (t) => {
  const client = new QueryClient();
  let reads = 0;
  const options = ["alpha", "beta", "gamma"].map((name) => ({
    queryKey: ["tenant-a", name],
    queryFn: async () => ++reads,
    staleTime: Infinity,
  }));
  for (const option of options) await client.fetchQuery(option);
  reads = 0;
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
    { queryKey: ["tenant-a"] },
    () => undefined,
  );
  t.after(() => {
    stop();
    for (const off of unsubscribe) off();
    focusManager.setFocused(undefined);
  });

  focusManager.setFocused(true);
  (await listener.promise).onReady();
  await setImmediate();
  await setImmediate();
  await setImmediate();
  assert.equal(reads, 2);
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
