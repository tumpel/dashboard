import { decode } from "@tumpel/schemas";
import pTimeout from "p-timeout";
import type { TokenLookup } from "../auth/oauth.ts";
import { onSignInsChanged, readSignIns } from "../auth/token-store.ts";
import { eventLockName, WorkerMessageSchema } from "./event-messages.ts";
import type { EventListener, EventSubscription, TranscriptFollowPair } from "./port.ts";

const ATTACH_TIMEOUT_MS = 5_000;

export type EventFrame = Extract<ReturnType<typeof decode<"EventFrameSchema">>, { success: true }>["data"];

export const readFrame = (text: string, notify: (unrecognised: unknown[]) => void): EventFrame | null => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const decoded = decode("EventFrameSchema", value);
  if (!decoded.success) return null;
  if (decoded.unrecognised.length > 0) notify(decoded.unrecognised);
  return decoded.data;
};

export const deliverEvent = (event: EventFrame, listener: Pick<EventListener, "onEvent">): void => {
  if (event.event !== "Unrecognised" && "eventId" in event) listener.onEvent(event);
};

export const followEvents = (
  apiOrigin: string,
  tenantId: string,
  accessToken: (tenantId: string) => Promise<TokenLookup>,
  notify: (unrecognised: unknown[]) => void,
  listener: EventListener,
): EventSubscription => {
  const lifecycle = new AbortController();
  let disconnect: (() => void) | undefined;
  let attachedName: string | undefined;
  let failed = false;
  let paused = false;
  let seenReady = false;
  let follows: TranscriptFollowPair[] = [];
  let followPort: MessagePort | undefined;

  const sendFollows = (): void => {
    followPort?.postMessage({ type: "TranscriptFollow", sessions: follows });
  };

  const currentName = (): string | undefined => {
    const signIn = readSignIns()[tenantId];
    if (signIn === undefined) return undefined;
    return JSON.stringify([apiOrigin, tenantId, signIn.email, signIn.signedInAt]);
  };
  const isCurrent = (): boolean => currentName() === attachedName;
  const detach = (): void => {
    disconnect?.();
    disconnect = undefined;
    followPort = undefined;
  };
  const ready = (): void => {
    failed = false;
    listener.onReady();
  };
  const reportFailure = (reconnect: () => void): void => {
    failed = true;
    listener.onFailed(reconnect);
  };
  const attachFailed = (): void => {
    detach();
    reportFailure(() => {
      if (!lifecycle.signal.aborted && disconnect === undefined) attach();
    });
  };
  const attach = (): void => {
    const name = currentName();
    if (name !== attachedName) seenReady = false;
    attachedName = name;
    if (paused || name === undefined) return;
    if (typeof SharedWorker === "undefined") {
      listener.onFailed();
      return;
    }
    const lock = eventLockName(name);
    let worker: SharedWorker;
    try {
      worker = new SharedWorker(new URL("./event-worker.ts", import.meta.url), { type: "module", name });
    } catch {
      attachFailed();
      return;
    }
    const { port } = worker;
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
    followPort = port;
    if (follows.length > 0) sendFollows();

    const isAttached = (): boolean => !signal.aborted && currentName() === name;
    const reconnect = (): void => {
      if (disconnect === close && isAttached()) port.postMessage("Reconnect");
    };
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
        if (message.state === "Ready") seenReady = true;
        acknowledged.resolve();
        if (message.state === "Failed") reportFailure(reconnect);
        if (message.state === "Ready" && failed) ready();
        return;
      }
      if (message.kind === "Failed") return reportFailure(reconnect);
      const event = readFrame(message.text, notify);
      if (event === null) return listener.onGap();
      if (event.event === "EventsReady") {
        if (seenReady) listener.onTranscriptReconnect();
        seenReady = true;
        if (waitingForReady || failed) ready();
        waitingForReady = false;
      }
      if (event.event === "EventsReset") {
        waitingForReady = false;
        failed = false;
        seenReady = true;
        return listener.onReset();
      }
      if (
        event.event === "TranscriptFollowing" ||
        event.event === "TranscriptAppended" ||
        event.event === "TranscriptStored"
      )
        return listener.onTranscript(event);
      deliverEvent(event, listener);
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
        attachFailed();
      });
  };

  const restore = (): void => {
    paused = false;
    if (currentName() !== undefined) {
      listener.onReady();
      listener.onTranscriptReconnect();
    }
    attach();
  };
  const { signal } = lifecycle;
  window.addEventListener(
    "pagehide",
    () => {
      paused = true;
      detach();
    },
    { signal },
  );
  window.addEventListener(
    "pageshow",
    ({ persisted }) => {
      if (persisted) restore();
    },
    { signal },
  );
  document.addEventListener("resume", restore, { signal });
  const stopWatching = onSignInsChanged(() => {
    if (!isCurrent()) {
      detach();
      attach();
    }
  });
  attach();

  return {
    setTranscriptFollows: (sessions) => {
      follows = sessions;
      sendFollows();
    },
    stop: () => {
      lifecycle.abort();
      stopWatching();
      detach();
    },
  };
};
