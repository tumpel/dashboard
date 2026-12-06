import { pEvent } from "p-event";
import pTimeout from "p-timeout";
import { z } from "zod";
import { runEvents, TOKEN_TIMEOUT_MS } from "./event-connection.ts";
import { eventLockName, TokenReplySchema, type WorkerMessage, type WorkerState } from "./event-messages.ts";

const WorkerNameSchema = z.tuple([z.url(), z.string(), z.string(), z.number()]);

type WorkerScope = EventTarget & {
  name: string;
  navigator: { locks: { request(name: string, callback: () => Promise<void>): Promise<void> } };
  close(): void;
};

interface WorkerLifetime {
  signal: AbortSignal;
  finished: Promise<void>;
  attach(port: MessagePort): void;
}

const holdEventsLock = (scope: WorkerScope, apiOrigin: string): WorkerLifetime => {
  const ports: MessagePort[] = [];
  let state: WorkerState = "Connecting";
  const controller = new AbortController();
  const { signal } = controller;
  const acquired = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  const finished = scope.navigator.locks.request(eventLockName(scope.name), () => {
    acquired.resolve();
    return released.promise;
  });

  const broadcast = (message: WorkerMessage): void => {
    for (const port of ports) port.postMessage(message);
  };

  const provideToken = async (): Promise<string | null> => {
    const port = ports[0];
    if (port === undefined) return null;
    const channel = new MessageChannel();
    channel.port1.start();
    const reply = pEvent<"message", MessageEvent<unknown>>(channel.port1, "message", { signal });
    port.postMessage({ kind: "TokenRequest" } satisfies WorkerMessage, [channel.port2]);
    const message = await pTimeout(reply, {
      milliseconds: TOKEN_TIMEOUT_MS,
      signal,
      fallback: () => {
        const index = ports.indexOf(port);
        if (index >= 0) {
          ports.splice(index, 1);
          ports.push(port);
        }
        throw new Error("The tab did not answer the live events token request.");
      },
    }).finally(() => channel.port1.close());
    const token = TokenReplySchema.safeParse(message.data);
    if (!token.success) throw new Error("The tab sent an invalid live events token reply.");
    return token.data;
  };

  let running: Promise<void>;
  const start = (): void => {
    state = "Connecting";
    running = runEvents(
      apiOrigin,
      provideToken,
      signal,
      (text, decoded) => {
        if (decoded?.success && (decoded.data.event === "EventsReady" || decoded.data.event === "EventsReset")) {
          state = "Ready";
        }
        broadcast({ kind: "Frame", text });
      },
      () => {
        state = "Connecting";
      },
    ).catch(() => {
      if (signal.aborted) return;
      state = "Failed";
      broadcast({ kind: "Failed" });
    });
  };

  const attach = (port: MessagePort): void => {
    ports.unshift(port);
    port.onmessage = ({ data }: MessageEvent<unknown>) => {
      const index = ports.indexOf(port);
      if (index < 0) return;
      if (data === "Reconnect" && state === "Failed") start();
      if (data !== "Detach") return;
      ports.splice(index, 1);
      port.close();
      if (ports.length > 0) return;
      controller.abort();
      void running.then(released.resolve);
    };
    port.postMessage({ kind: "Attached", state } satisfies WorkerMessage);
    if (ports.length === 1) start();
  };

  return {
    signal,
    finished,
    attach: (port) => {
      void acquired.promise.then(() => attach(port));
    },
  };
};

export const serveEventPorts = (scope: WorkerScope): void => {
  const [apiOrigin] = WorkerNameSchema.parse(JSON.parse(scope.name));
  let lifetime: WorkerLifetime | undefined;
  scope.addEventListener("connect", (event) => {
    if (!(event instanceof MessageEvent)) return;
    const port = event.ports[0];
    if (port === undefined) return;
    if (lifetime === undefined || lifetime.signal.aborted) {
      const current = holdEventsLock(scope, apiOrigin);
      lifetime = current;
      void current.finished.then(() => {
        if (lifetime === current) scope.close();
      });
    }
    lifetime.attach(port);
  });
};
