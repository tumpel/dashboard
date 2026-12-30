import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, type TestContext, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { TranscriptFollowSchema } from "@tumpel/schemas";
import { pEvent, pEventMultiple } from "p-event";
import { WorkerMessageSchema } from "../src/api/event-messages.ts";
import { serveEventPorts } from "../src/api/event-worker-ports.ts";
import { createHttpApi } from "../src/api/http.ts";
import type { EventListener, LiveStatus, TranscriptFollowPair, TumpelApi } from "../src/api/port.ts";
import { createAuth } from "../src/auth/oauth.ts";
import { writeSignIn } from "../src/auth/token-store.ts";
import { followLiveQueries } from "../src/live-queries.ts";

Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: Object.assign(new EventTarget(), { localStorage }),
});
Object.defineProperty(globalThis, "document", { value: new EventTarget() });

const signIn = {
  tenantId: "tenant-a",
  tenantName: "Tenant A",
  email: "person@example.com",
  signedInAt: 1,
  refreshToken: "first",
};
let server: Server;
let origin: string;
let slowRefresh: { started: PromiseWithResolvers<void>; release: PromiseWithResolvers<void> } | undefined;
let firstRefreshes = 0;

before(async () => {
  server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += String(chunk);
    const refresh = new URLSearchParams(body).get("refresh_token");
    if (refresh === "first") {
      firstRefreshes += 1;
      if (firstRefreshes === 2 && slowRefresh !== undefined) {
        slowRefresh.started.resolve();
        await slowRefresh.release.promise;
      }
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        access_token: `access-${refresh}-${firstRefreshes}`,
        refresh_token: refresh,
        token_type: "Bearer",
        expires_in: 3600,
        scope: "",
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  slowRefresh?.release.resolve();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

class Socket extends EventTarget {
  readonly url: URL;
  readonly protocols: string[];
  closed = false;
  readyState: number = WebSocket.OPEN;
  readonly follows = new EventEmitter<{ follow: [TranscriptFollowPair[]] }>();

  constructor(url: URL, protocols: string[]) {
    super();
    this.url = url;
    this.protocols = protocols;
  }

  receive(frame: unknown): void {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(frame) }));
  }

  answerPing(): void {
    this.dispatchEvent(new MessageEvent("message", { data: "pong" }));
  }

  send(text: string): void {
    const { sessions } = TranscriptFollowSchema.parse(JSON.parse(text));
    this.follows.emit("follow", sessions);
  }

  close(): void {
    this.closed = true;
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(new Event("close"));
  }
}

class WorkerBoundary extends EventTarget {
  readonly name: string;
  readonly closed = Promise.withResolvers<void>();
  readonly navigator = {
    locks: {
      request: (name: string, hold: () => Promise<void>): Promise<void> =>
        navigator.locks.request(name, () => Promise.race([hold(), this.closed.promise])),
    },
  };

  constructor(name: string) {
    super();
    this.name = name;
    serveEventPorts(this);
  }

  close(): void {
    this.closed.resolve();
  }

  connect(): MessagePort {
    const { port1, port2 } = new MessageChannel();
    this.dispatchEvent(new MessageEvent("connect", { ports: [port2] }));
    return port1;
  }
}

const turnStarted = {
  event: "TurnStarted",
  eventId: 2,
  tenantId: "tenant-a",
  sessionId: "ses_1",
  turnId: "trn_1",
  createdAt: 1,
};
const tabsAndSockets = (t: TestContext) => {
  localStorage.clear();
  writeSignIn(signIn);
  firstRefreshes = 0;
  slowRefresh = undefined;
  const scopes = new Map<string, WorkerBoundary>();
  const created: WorkerBoundary[] = [];
  const sockets: Socket[] = [];
  const opened = new EventEmitter<{ socket: [Socket] }>();
  const unsubscribe: (() => void)[] = [];
  t.mock.method(globalThis, "WebSocket", function open(url: URL, protocols: string[]) {
    const socket = new Socket(url, protocols);
    sockets.push(socket);
    opened.emit("socket", socket);
    return socket;
  });
  Object.defineProperty(globalThis, "SharedWorker", {
    configurable: true,
    value: function SharedWorkerBoundary(_script: URL, { name }: { name: string }) {
      let scope = scopes.get(name);
      if (scope === undefined) {
        scope = new WorkerBoundary(name);
        scopes.set(name, scope);
        created.push(scope);
        const worker = scope;
        void worker.closed.promise.then(() => {
          if (scopes.get(name) === worker) scopes.delete(name);
        });
      }
      return { port: scope.connect() };
    },
  });
  t.after(async () => {
    for (const detach of unsubscribe) detach();
    slowRefresh?.release.resolve();
    await Promise.all(created.map((worker) => worker.closed.promise));
    Reflect.deleteProperty(globalThis, "SharedWorker");
  });

  const connectTab = (
    auth: ReturnType<typeof createAuth>,
    subscribe: (api: TumpelApi) => () => void,
    notify: (values: unknown[]) => void = () => undefined,
  ) => {
    const tab = Object.assign(new EventTarget(), { localStorage });
    Object.defineProperty(globalThis, "window", { configurable: true, value: tab });
    const api = createHttpApi(origin, signIn.tenantId, auth.accessToken, notify);
    unsubscribe.push(subscribe(api));
    return { tab, api };
  };

  return {
    sockets,
    created,
    nextSocket: (signal?: AbortSignal): Promise<Socket> => pEvent<"socket", Socket>(opened, "socket", { signal }),
    attach: (
      auth: ReturnType<typeof createAuth>,
      listeners: Partial<EventListener> = {},
      notify: (values: unknown[]) => void = () => undefined,
    ): EventTarget =>
      connectTab(
        auth,
        (api) =>
          api.followEvents({
            onEvent: () => undefined,
            onGap: () => assert.fail("the worker reported a gap"),
            onReady: () => undefined,
            onReset: () => assert.fail("the worker reported a reset"),
            onLost: () => assert.fail("the worker lost its socket"),
            onFailed: () => assert.fail("the worker reported a failure"),
            onTranscript: () => undefined,
            onTranscriptReconnect: () => undefined,
            ...listeners,
          }).stop,
        notify,
      ).tab,
    watchQueries: (client: QueryClient, onStatus: (status: LiveStatus) => void = () => undefined): TumpelApi =>
      connectTab(createAuth(origin, origin), (api) =>
        followLiveQueries(client, signIn.tenantId, api.followEvents, () => [], {}, onStatus),
      ).api,
  };
};

test("two tabs on one sign-in share one socket and receive its events", async (t) => {
  const tabs = tabsAndSockets(t);
  const opened = tabs.nextSocket();
  const firstReady = Promise.withResolvers<void>();
  const firstEvent = Promise.withResolvers<number>();
  const secondEvent = Promise.withResolvers<number>();
  const notices: unknown[][] = [];
  tabs.attach(createAuth(origin, origin), {
    onReady: () => firstReady.resolve(),
    onEvent: (event) => firstEvent.resolve(event.eventId),
  });
  const socket = await opened;
  socket.receive({ event: "EventsReady", lastEventId: 0 });
  await firstReady.promise;
  tabs.attach(
    createAuth(origin, origin),
    {
      onReady: () => assert.fail("an already-ready worker triggered an initial refetch"),
      onEvent: (event) => secondEvent.resolve(event.eventId),
    },
    (values) => notices.push(values),
  );
  await setImmediate();
  socket.receive({ event: "EventFromANewerControlPlane", eventId: 1 });
  socket.receive(turnStarted);

  assert.deepEqual(await Promise.all([firstEvent.promise, secondEvent.promise]), [2, 2]);
  assert.deepEqual(notices, [["EventFromANewerControlPlane"]]);
  assert.equal(tabs.sockets.length, 1);
});

test("a passed soft limit reaches the tab without an update notice", async (t) => {
  const tabs = tabsAndSockets(t);
  const opened = tabs.nextSocket();
  const ready = Promise.withResolvers<void>();
  const received = Promise.withResolvers<string>();
  const notices: unknown[][] = [];
  tabs.attach(
    createAuth(origin, origin),
    { onReady: () => ready.resolve(), onEvent: (event) => received.resolve(event.event) },
    (values) => notices.push(values),
  );
  const socket = await opened;
  socket.receive({ event: "EventsReady", lastEventId: 0 });
  await ready.promise;
  socket.receive({
    event: "SoftLimitPassed",
    eventId: 1,
    tenantId: "tenant-a",
    createdAt: 60_000,
    sessionId: "ses_1",
    limit: "Writes",
    scope: "Tenant",
    softPerMinute: 120,
    used: 121,
    since: 0,
    most: { client: { kind: "Session", sessionId: "ses_1" }, used: 90, calls: [{ call: "sendTurn", used: 90 }] },
  });

  assert.equal(await received.promise, "SoftLimitPassed");
  assert.deepEqual(notices, []);
});

test("the first ready frame refreshes an active view past its first read", async (t) => {
  const tabs = tabsAndSockets(t);
  const client = new QueryClient();
  let stored = "before";
  const query = new QueryObserver(client, { queryKey: ["sessions"], queryFn: async () => stored });
  const firstRead = Promise.withResolvers<void>();
  const updated = Promise.withResolvers<string>();
  t.after(
    query.subscribe(({ data }) => {
      if (data === "before") firstRead.resolve();
      if (data === "after") updated.resolve(data);
    }),
  );
  const opened = tabs.nextSocket();
  tabs.attach(createAuth(origin, origin), {
    onReady: () => void client.refetchQueries({ type: "active" }),
  });
  await firstRead.promise;
  stored = "after";
  const socket = await opened;
  socket.receive({ event: "EventsReady", lastEventId: 2 });

  assert.equal(await updated.promise, "after");
});

test("a port from an earlier sign-in cannot use the replacement sign-in", async (t) => {
  const tabs = tabsAndSockets(t);
  const auth = createAuth(origin, origin);
  const opened = tabs.nextSocket();
  const ready = Promise.withResolvers<void>();
  const newReady = Promise.withResolvers<void>();
  let readyCount = 0;
  const oldEvents: number[] = [];
  const tab = tabs.attach(auth, {
    onReady: () => {
      readyCount += 1;
      if (readyCount === 1) ready.resolve();
      if (readyCount === 2) newReady.resolve();
    },
    onEvent: (event) => oldEvents.push(event.eventId),
  });
  const oldSocket = await opened;
  oldSocket.receive({ event: "EventsReady", lastEventId: 1 });
  await ready.promise;

  const next = tabs.nextSocket();
  const replacement = { ...signIn, signedInAt: 2, refreshToken: "replacement" };
  localStorage.setItem("tumpel.signins", JSON.stringify({ [signIn.tenantId]: replacement }));
  tab.dispatchEvent(Object.assign(new Event("storage"), { key: "tumpel.signins" }));
  oldSocket.receive(turnStarted);
  const newSocket = await next;
  assert.equal(newSocket.url.searchParams.has("afterEventId"), false);
  newSocket.receive({ event: "EventsReady", lastEventId: 2 });
  await newReady.promise;

  assert.equal(new Set(tabs.created.map((worker) => worker.name)).size, 2);
  assert.equal(tabs.created.at(-1)?.name, JSON.stringify([origin, replacement.tenantId, replacement.email, 2]));
  assert.equal(tabs.sockets.length, 2);
  assert.deepEqual(oldEvents, []);
});

test("a late token reply is discarded and its tab remains attached", async (t) => {
  const tabs = tabsAndSockets(t);
  const slow = { started: Promise.withResolvers<void>(), release: Promise.withResolvers<void>() };
  slowRefresh = slow;
  const firstAuth = createAuth(origin, origin);
  const slowAuth = createAuth(origin, origin);
  const opened = tabs.nextSocket();
  const ready = Promise.withResolvers<void>();
  tabs.attach(firstAuth, { onReady: () => ready.resolve(), onLost: () => undefined });
  const firstSocket = await opened;
  firstSocket.receive({ event: "EventsReady", lastEventId: 1 });
  await ready.promise;

  const slowTabEvent = Promise.withResolvers<number>();
  tabs.attach(slowAuth, { onEvent: (event) => slowTabEvent.resolve(event.eventId), onLost: () => undefined });
  await setImmediate();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  firstSocket.answerPing();
  firstSocket.close();
  await slow.started.promise;
  t.mock.timers.tick(5_000);
  await setImmediate();
  slow.release.resolve();
  assert.equal((await slowAuth.accessToken(signIn.tenantId)).kind, "Token");
  await setImmediate();
  assert.equal(tabs.sockets.length, 1);

  const next = tabs.nextSocket();
  t.mock.timers.tick(1_000);
  const replacement = await next;
  assert.deepEqual(replacement.protocols, firstSocket.protocols);
  replacement.receive({ event: "EventsReady", lastEventId: 1 });
  await setImmediate();
  replacement.receive(turnStarted);
  assert.equal(await slowTabEvent.promise, 2);
});

test("a worker that dies before acknowledging the attach times out", async (t) => {
  const tabs = tabsAndSockets(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let attempts = 0;
  Object.defineProperty(globalThis, "SharedWorker", {
    configurable: true,
    value: function ClosedWorkerBoundary() {
      attempts += 1;
      const { port1, port2 } = new MessageChannel();
      port2.close();
      return { port: port1 };
    },
  });
  const failed = Promise.withResolvers<void>();
  tabs.attach(createAuth(origin, origin), { onFailed: () => failed.resolve() });
  await setImmediate();
  t.mock.timers.tick(5_000);
  await failed.promise;

  assert.equal(attempts, 1);
  assert.equal(tabs.sockets.length, 0);
});

test("a worker that dies during the socket handshake is replaced after releasing its lock", async (t) => {
  const tabs = tabsAndSockets(t);
  const opened = tabs.nextSocket();
  const ready = Promise.withResolvers<void>();
  tabs.attach(createAuth(origin, origin), { onReady: () => ready.resolve() });
  await opened;
  const worker = tabs.created[0];
  assert.ok(worker);

  const next = tabs.nextSocket();
  worker.close();
  const replacement = await next;
  replacement.receive({ event: "EventsReady", lastEventId: 1 });
  await ready.promise;
  assert.equal(tabs.created.length, 2);
  assert.equal(tabs.sockets.length, 2);
});

test("the worker retries on the remaining tab when the token tab closes", async (t) => {
  const tabs = tabsAndSockets(t);
  const slow = { started: Promise.withResolvers<void>(), release: Promise.withResolvers<void>() };
  slowRefresh = slow;
  const firstAuth = createAuth(origin, origin);
  const opened = tabs.nextSocket();
  const ready = Promise.withResolvers<void>();
  const received = Promise.withResolvers<number>();
  tabs.attach(firstAuth, {
    onReady: () => ready.resolve(),
    onEvent: (event) => received.resolve(event.eventId),
    onLost: () => undefined,
  });
  const first = await opened;
  first.receive({ event: "EventsReady", lastEventId: 1 });
  await ready.promise;
  const tokenTab = tabs.attach(createAuth(origin, origin), { onLost: () => undefined });
  await setImmediate();

  t.mock.timers.enable({ apis: ["setTimeout"] });
  first.answerPing();
  first.close();
  await slow.started.promise;
  tokenTab.dispatchEvent(new Event("pagehide"));
  t.mock.timers.tick(5_000);
  await setImmediate();

  const next = tabs.nextSocket();
  t.mock.timers.tick(1_000);
  const replacement = await next;
  assert.deepEqual(replacement.protocols, first.protocols);
  replacement.receive({ event: "EventsReady", lastEventId: 1 });
  await setImmediate();
  replacement.receive(turnStarted);

  assert.equal(await received.promise, 2);
  assert.equal(tabs.created.length, 1);
  assert.equal(tabs.sockets.length, 2);
});

test("the worker keeps serving the remaining tab when its first tab closes", async (t) => {
  const tabs = tabsAndSockets(t);
  const opened = tabs.nextSocket();
  const ready = Promise.withResolvers<void>();
  const first = tabs.attach(createAuth(origin, origin), { onReady: () => ready.resolve() });
  const socket = await opened;
  socket.receive({ event: "EventsReady", lastEventId: 1 });
  await ready.promise;
  const received = Promise.withResolvers<number>();
  tabs.attach(createAuth(origin, origin), { onEvent: (event) => received.resolve(event.eventId) });
  await setImmediate();

  first.dispatchEvent(new Event("pagehide"));
  await setImmediate();
  socket.receive(turnStarted);

  assert.equal(await received.promise, 2);
  assert.equal(socket.closed, false);
  assert.equal(tabs.created.length, 1);
  assert.equal(tabs.sockets.length, 1);
});

test("the worker starts a fresh run when a tab attaches just after the last detach", async (t) => {
  const tabs = tabsAndSockets(t);
  const auth = createAuth(origin, origin);
  const opening = tabs.nextSocket(t.signal);
  const ready = Promise.withResolvers<void>();
  const first = tabs.attach(auth, { onReady: () => ready.resolve() });
  const socket = await opening;
  socket.receive({ event: "EventsReady", lastEventId: 1 });
  await ready.promise;
  const worker = tabs.created[0];
  assert.ok(worker);

  const closed = pEvent(socket, "close", { signal: t.signal, rejectionEvents: [] });
  first.dispatchEvent(new Event("pagehide"));
  await closed;
  const port = worker.connect();
  try {
    const messages = pEventMultiple<"message", MessageEvent<unknown>>(port, "message", { count: 2, signal: t.signal });
    port.start();
    const [attached, request] = await messages;
    assert.deepEqual(WorkerMessageSchema.parse(attached?.data), { kind: "Attached", state: "Connecting" });
    assert.deepEqual(WorkerMessageSchema.parse(request?.data), { kind: "TokenRequest" });
    const reply = request?.ports[0];
    assert.ok(reply);
    const token = await auth.accessToken(signIn.tenantId);
    assert.equal(token.kind, "Token");
    const replacement = tabs.nextSocket(t.signal);
    reply.postMessage(token.token);
    reply.close();
    assert.notEqual(await replacement, socket);
    assert.equal(tabs.sockets.length, 2);
  } finally {
    port.postMessage("Detach");
    port.close();
  }
});

test("a tab attaching after the worker fails hears the failure", async (t) => {
  const tabs = tabsAndSockets(t);
  const auth = createAuth(origin, origin);
  await auth.accessToken(signIn.tenantId);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const failed = Promise.withResolvers<void>();
  let opening = tabs.nextSocket();
  tabs.attach(auth, { onFailed: () => failed.resolve(), onLost: () => undefined });
  for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000]) {
    (await opening).dispatchEvent(new Event("error"));
    await setImmediate();
    opening = tabs.nextSocket();
    t.mock.timers.tick(delay);
  }
  (await opening).dispatchEvent(new Event("error"));
  await failed.promise;

  const lateFailure = Promise.withResolvers<() => void>();
  const ready = Promise.withResolvers<void>();
  const client = new QueryClient();
  tabs.watchQueries(client, ({ state, reconnect }) => {
    if (state === "Live") ready.resolve();
    if (reconnect !== undefined) lateFailure.resolve(reconnect);
  });
  const reconnect = await lateFailure.promise;
  assert.equal(tabs.sockets.length, 10);
  assert.equal(tabs.created.length, 1);

  const reopened = tabs.nextSocket();
  reconnect();
  (await reopened).receive({ event: "EventsReady", lastEventId: 0 });
  await ready.promise;
  assert.equal(tabs.sockets.length, 11);
  assert.equal(tabs.created.length, 1);
});

test("a lost socket shows in every tab, also one that opens meanwhile, until the next socket is ready", async (t) => {
  const tabs = tabsAndSockets(t);
  const statuses = new EventEmitter<{ first: [string]; second: [string] }>();
  const next = (tab: "first" | "second"): Promise<string> => pEvent<typeof tab, string>(statuses, tab);
  const opened = tabs.nextSocket();
  tabs.watchQueries(new QueryClient(), ({ state }) => statuses.emit("first", state));
  const live = next("first");
  const socket = await opened;
  socket.receive({ event: "EventsReady", lastEventId: 0 });
  assert.equal(await live, "Live");

  const lost = next("first");
  const reopened = tabs.nextSocket();
  socket.close();
  assert.equal(await lost, "Reconnecting");
  const joined = next("second");
  tabs.watchQueries(new QueryClient(), ({ state }) => statuses.emit("second", state));
  assert.equal(await joined, "Reconnecting");

  const back = Promise.all([next("first"), next("second")]);
  (await reopened).receive({ event: "EventsReady", lastEventId: 0 });
  assert.deepEqual(await back, ["Live", "Live"]);
});
