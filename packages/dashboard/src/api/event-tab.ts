import { decode } from "@tumpel/schemas";
import pTimeout from "p-timeout";
import type { TokenLookup } from "../auth/oauth.ts";
import { onSignInsChanged, readSignIns } from "../auth/token-store.ts";
import { eventLockName, WorkerMessageSchema } from "./event-messages.ts";
import type { EventListener } from "./port.ts";

const ATTACH_TIMEOUT_MS = 5_000;

export const followEvents = (
  apiOrigin: string,
  tenantId: string,
  accessToken: (tenantId: string) => Promise<TokenLookup>,
  notify: (unrecognised: unknown[]) => void,
  listener: EventListener,
): (() => void) => {
  const signIn = readSignIns()[tenantId];
  if (signIn === undefined) return () => undefined;
  if (typeof SharedWorker === "undefined") {
    listener.onGap();
    return () => undefined;
  }
  const { email, signedInAt } = signIn;
  const name = JSON.stringify([apiOrigin, tenantId, email, signedInAt]);
  const lock = eventLockName(name);
  let disconnect: (() => void) | undefined;

  const isCurrent = (): boolean => {
    const current = readSignIns()[tenantId];
    return current?.email === email && current.signedInAt === signedInAt;
  };
  const detach = (): void => {
    disconnect?.();
    disconnect = undefined;
  };
  const attach = (): void => {
    if (!isCurrent()) return;
    const { port } = new SharedWorker(new URL("./event-worker.ts", import.meta.url), { type: "module", name });
    const controller = new AbortController();
    const { signal } = controller;
    const acknowledged = Promise.withResolvers<void>();
    let waitingForReady = false;
    let previous = disconnect;
    const releasePrevious = (): void => {
      previous?.();
      previous = undefined;
    };
    const close = (): void => {
      controller.abort();
      port.postMessage("Detach");
      port.close();
      releasePrevious();
    };
    disconnect = close;

    const isAttached = (): boolean => !signal.aborted && isCurrent();
    const answerToken = async (reply: MessagePort): Promise<void> => {
      try {
        const lookup = isAttached() ? await accessToken(tenantId) : null;
        reply.postMessage(lookup?.kind === "Token" && isAttached() ? lookup.token : null);
      } finally {
        reply.close();
      }
    };

    port.onmessage = ({ data, ports }: MessageEvent<unknown>) => {
      const parsed = WorkerMessageSchema.safeParse(data);
      if (!parsed.success) {
        if (disconnect === close && isAttached()) listener.onGap();
        return;
      }
      const message = parsed.data;
      if (message.kind === "TokenRequest") {
        const reply = ports[0];
        if (reply !== undefined) void answerToken(reply);
        return;
      }
      if (disconnect !== close || !isAttached()) return;
      if (message.kind === "Attached") {
        waitingForReady = message.state === "Connecting";
        acknowledged.resolve();
        if (message.state === "Failed") listener.onGap();
        return;
      }
      if (message.kind === "Failed") return listener.onGap();
      let value: unknown;
      try {
        value = JSON.parse(message.text);
      } catch {
        return listener.onGap();
      }
      const decoded = decode("EventFrameSchema", value);
      if (!decoded.success) return listener.onGap();
      if (decoded.unrecognised.length > 0) notify(decoded.unrecognised);
      const event = decoded.data;
      if (event.event === "EventsReady" && waitingForReady) {
        waitingForReady = false;
        listener.onReady();
      }
      if (event.event === "EventsReset") return listener.onGap();
      if (event.event !== "Unrecognised" && "eventId" in event) listener.onEvent(event);
    };

    void pTimeout(acknowledged.promise, { milliseconds: ATTACH_TIMEOUT_MS, signal })
      .then(() => {
        releasePrevious();
        return navigator.locks.request(lock, { mode: "shared", signal }, () => undefined);
      })
      .then(() => {
        if (disconnect !== close || !isAttached()) return;
        detach();
        attach();
      })
      .catch(() => {
        if (disconnect !== close || !isAttached()) return;
        detach();
        listener.onGap();
      });
  };

  const restore = (): void => {
    if (!isCurrent()) return;
    attach();
    listener.onReady();
  };
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  window.addEventListener("pagehide", detach, { signal });
  window.addEventListener(
    "pageshow",
    ({ persisted }) => {
      if (persisted) restore();
    },
    { signal },
  );
  document.addEventListener("resume", restore, { signal });
  const stopWatching = onSignInsChanged(() => {
    if (!isCurrent()) detach();
  });
  queueMicrotask(() => {
    if (!signal.aborted && disconnect === undefined) attach();
  });

  return () => {
    lifecycle.abort();
    stopWatching();
    detach();
  };
};
