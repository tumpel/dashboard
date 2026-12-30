import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { connectEvents, runEvents } from "../src/api/event-connection.ts";

class TestSocket extends EventTarget {
  closed = false;

  close(): void {
    this.closed = true;
    this.dispatchEvent(new Event("close"));
  }
}

const advanceRetries = async (t: TestContext): Promise<void> => {
  for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000]) {
    await setImmediate();
    t.mock.timers.tick(delay);
  }
};

test("a handshake timeout closes its socket before the next attempt opens", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const first = new TestSocket();
  const next = new TestSocket();
  const firstOpened = Promise.withResolvers<void>();
  const nextOpened = Promise.withResolvers<void>();
  let opened = 0;
  t.mock.method(globalThis, "WebSocket", function open(url: URL, protocols: string[]) {
    assert.equal(url.href, "wss://api.example.com/v1/events?transcripts=true");
    assert.deepEqual(protocols, ["tumpel.bearer", "tumpel.bearer.token"]);
    opened += 1;
    if (opened === 1) {
      firstOpened.resolve();
      return first;
    }
    assert.equal(first.closed, true);
    nextOpened.resolve();
    return next;
  });
  const failed = assert.rejects(
    connectEvents("https://api.example.com", async () => "token"),
    /handshake failed/,
  );
  await Promise.race([firstOpened.promise, failed]);
  t.mock.timers.tick(10_000);
  await failed;

  const attempt = connectEvents("https://api.example.com", async () => "token");
  await Promise.race([nextOpened.promise, attempt]);
  const frames = [
    JSON.stringify({ event: "TurnStarted", eventId: 5 }),
    JSON.stringify({ event: "TurnCompleted", eventId: 6 }),
    JSON.stringify({ event: "EventsReady", lastEventId: 6 }),
  ];
  for (const data of frames) next.dispatchEvent(new MessageEvent("message", { data }));
  assert.deepEqual(await attempt, { socket: next, frames });
});

test("a socket that opens after the handshake deadline is never accepted", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const socket = new TestSocket();
  const connecting = Promise.withResolvers<void>();
  t.mock.method(globalThis, "WebSocket", function open() {
    connecting.resolve();
    return socket;
  });
  const failed = assert.rejects(
    connectEvents("https://api.example.com", async () => "token"),
    /handshake failed/,
  );
  await Promise.race([connecting.promise, failed]);
  t.mock.timers.tick(10_000);

  socket.dispatchEvent(new Event("open"));
  socket.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ event: "EventsReady", lastEventId: 5 }) }));
  await failed;
  assert.equal(socket.closed, true);
});

test("ten provider failures end the run in Failed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let requests = 0;
  const failed = assert.rejects(
    runEvents(
      "https://api.example.com",
      async () => {
        requests += 1;
        throw new Error("No provider response");
      },
      new AbortController().signal,
      () => assert.fail("a failed provider delivered a frame"),
      () => undefined,
    ),
    /token request failed/,
  );
  await advanceRetries(t);

  await failed;
  assert.equal(requests, 10);
});

test("ten handshake failures end the run in Failed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sockets: TestSocket[] = [];
  t.mock.method(globalThis, "WebSocket", function open() {
    const socket = new TestSocket();
    sockets.push(socket);
    queueMicrotask(() => socket.dispatchEvent(new Event("error")));
    return socket;
  });
  const failed = assert.rejects(
    runEvents(
      "https://api.example.com",
      async () => "token",
      new AbortController().signal,
      () => assert.fail("a failed handshake delivered a frame"),
      () => undefined,
    ),
    /handshake failed/,
  );
  await advanceRetries(t);

  await failed;
  assert.equal(sockets.length, 10);
  assert.ok(sockets.every((socket) => socket.closed));
});

test("the tenth attempt is accepted and delivers replay before live frames", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const replay = [
    JSON.stringify({
      event: "TurnStarted",
      eventId: 5,
      tenantId: "tenant-a",
      createdAt: 1,
      sessionId: "ses_1",
      turnId: "trn_1",
    }),
    JSON.stringify({ event: "EventsReady", lastEventId: 5 }),
  ];
  const live = JSON.stringify({ event: "FutureEvent", eventId: 6, tenantId: "tenant-a", createdAt: 2 });
  const urls: URL[] = [];
  const accepted = Object.assign(new TestSocket(), { send: () => undefined });
  const resumed = new TestSocket();
  t.mock.method(globalThis, "WebSocket", function open(url: URL) {
    urls.push(url);
    if (urls.length < 10) {
      const socket = new TestSocket();
      queueMicrotask(() => socket.dispatchEvent(new Event("error")));
      return socket;
    }
    if (urls.length === 10) {
      queueMicrotask(() => {
        for (const data of replay) accepted.dispatchEvent(new MessageEvent("message", { data }));
      });
      return accepted;
    }
    return resumed;
  });
  const controller = new AbortController();
  const received: string[] = [];
  const aborted = assert.rejects(
    runEvents(
      "https://api.example.com",
      async () => "token",
      controller.signal,
      (frame) => received.push(frame),
      () => undefined,
    ),
    { name: "AbortError" },
  );
  await advanceRetries(t);
  await setImmediate();
  assert.equal(urls.length, 10);
  assert.deepEqual(received, replay);

  accepted.dispatchEvent(new MessageEvent("message", { data: live }));
  assert.deepEqual(received, [...replay, live]);

  t.mock.timers.tick(15_000);
  accepted.dispatchEvent(new MessageEvent("message", { data: "pong" }));
  accepted.close();
  await setImmediate();
  assert.equal(urls.length, 11);
  assert.equal(urls[10]?.searchParams.get("afterEventId"), "6");

  controller.abort();
  await aborted;
  assert.equal(resumed.closed, true);
});

test("an abort ends the run and closes the accepted socket", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const socket = new TestSocket();
  const open = t.mock.method(globalThis, "WebSocket", function open() {
    return socket;
  });
  const controller = new AbortController();
  const frames: string[] = [];
  const aborted = assert.rejects(
    runEvents(
      "https://api.example.com",
      async () => "token",
      controller.signal,
      (frame) => frames.push(frame),
      () => undefined,
    ),
    { name: "AbortError" },
  );
  await setImmediate();
  assert.equal(open.mock.callCount(), 1);
  const ready = JSON.stringify({ event: "EventsReady", lastEventId: 5 });
  socket.dispatchEvent(new MessageEvent("message", { data: ready }));
  await setImmediate();
  assert.deepEqual(frames, [ready]);
  controller.abort();

  await aborted;
  assert.equal(socket.closed, true);
  t.mock.timers.tick(30_000);
  await setImmediate();
  assert.equal(open.mock.callCount(), 1);
});

test("an answered ping keeps the socket, and a ping without an answer in ten seconds opens a new one", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const sent: string[] = [];
  const sockets: TestSocket[] = [];
  t.mock.method(globalThis, "WebSocket", function open() {
    const socket = Object.assign(new TestSocket(), { send: (text: string) => sent.push(text) });
    sockets.push(socket);
    queueMicrotask(() =>
      socket.dispatchEvent(
        new MessageEvent("message", { data: JSON.stringify({ event: "EventsReady", lastEventId: 5 }) }),
      ),
    );
    return socket;
  });
  const controller = new AbortController();
  const frames: string[] = [];
  let lost = 0;
  const aborted = assert.rejects(
    runEvents(
      "https://api.example.com",
      async () => "token",
      controller.signal,
      (frame) => frames.push(frame),
      () => {
        lost += 1;
      },
    ),
    { name: "AbortError" },
  );
  await setImmediate();

  t.mock.timers.tick(15_000);
  assert.deepEqual(sent, ["ping"]);
  sockets[0]?.dispatchEvent(new MessageEvent("message", { data: "pong" }));
  t.mock.timers.tick(14_999);
  await setImmediate();
  assert.equal(lost, 0);
  assert.equal(frames.length, 1);

  t.mock.timers.tick(1);
  const event = JSON.stringify({ event: "FutureEvent", eventId: 6, tenantId: "tenant-a", createdAt: 2 });
  sockets[0]?.dispatchEvent(new MessageEvent("message", { data: event }));
  t.mock.timers.tick(10_000);
  await setImmediate();
  assert.deepEqual(sent, ["ping", "ping"]);
  assert.equal(lost, 1);
  assert.equal(sockets[0]?.closed, true);
  assert.equal(sockets.length, 2);

  controller.abort();
  await aborted;
});

test("ten sockets in a row that close before they answer a ping end the run in Failed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let opened = 0;
  t.mock.method(globalThis, "WebSocket", function open() {
    opened += 1;
    const socket = new TestSocket();
    queueMicrotask(() => {
      const data = JSON.stringify({ event: "EventsReady", lastEventId: 5 });
      socket.dispatchEvent(new MessageEvent("message", { data }));
      globalThis.setImmediate(() => {
        socket.dispatchEvent(new MessageEvent("message", { data: "pong" }));
        socket.close();
      });
    });
    return socket;
  });
  const failed = assert.rejects(
    runEvents(
      "https://api.example.com",
      async () => "token",
      new AbortController().signal,
      () => undefined,
      () => undefined,
    ),
    /lost before it answered a ping/,
  );
  await setImmediate();
  await setImmediate();
  assert.equal(opened, 1);
  for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000]) {
    await setImmediate();
    await setImmediate();
    t.mock.timers.tick(delay);
  }

  await failed;
  assert.equal(opened, 10);
});
