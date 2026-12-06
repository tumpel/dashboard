import { pEvent } from "p-event";
import pTimeout from "p-timeout";
import { z } from "zod";
import { runEvents, TOKEN_TIMEOUT_MS } from "./event-connection.ts";
import { TokenReplySchema, type WorkerMessage } from "./event-messages.ts";

const WorkerNameSchema = z.tuple([z.url(), z.string(), z.string(), z.number()]);

export const serveEventPorts = (scope: EventTarget, name: string): void => {
  const [apiOrigin] = WorkerNameSchema.parse(JSON.parse(name));
  const ports: MessagePort[] = [];
  let ready = false;
  let controller: AbortController | undefined;

  const broadcast = (message: WorkerMessage): void => {
    for (const port of ports) port.postMessage(message);
  };

  const provideToken = async (signal: AbortSignal): Promise<string | null> => {
    ready = false;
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

  scope.addEventListener("connect", (event) => {
    if (!(event instanceof MessageEvent)) return;
    const port = event.ports[0];
    if (port === undefined) return;
    ports.unshift(port);
    port.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (data !== "Detach") return;
      const index = ports.indexOf(port);
      if (index < 0) return;
      ports.splice(index, 1);
      port.close();
      if (ports.length > 0) return;
      controller?.abort();
      controller = undefined;
      ready = false;
    };
    port.postMessage({ kind: "Attached", ready } satisfies WorkerMessage);
    if (controller !== undefined) return;

    controller = new AbortController();
    const { signal } = controller;
    void runEvents(
      apiOrigin,
      () => provideToken(signal),
      signal,
      (text, decoded) => {
        if (decoded?.success && (decoded.data.event === "EventsReady" || decoded.data.event === "EventsReset"))
          ready = true;
        broadcast({ kind: "Frame", text });
      },
    ).then((result) => {
      if (result.kind === "Failed") broadcast({ kind: "Failed" });
    });
  });
};
