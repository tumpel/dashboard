import assert from "node:assert/strict";
import { test } from "node:test";
import { connectEvents } from "../src/api/event-connection.ts";

class TestSocket extends EventTarget {
  closed = false;

  close(): void {
    this.closed = true;
  }
}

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
