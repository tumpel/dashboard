import { decode, EventsReadySchema, EventsResetSchema } from "@tumpel/schemas";
import { pEvent } from "p-event";
import pRetry from "p-retry";
import pTimeout from "p-timeout";

export const TOKEN_TIMEOUT_MS = 5_000;
const HANDSHAKE_TIMEOUT_MS = 10_000;
const BEARER_SUBPROTOCOL = "tumpel.bearer";

type SocketMessage = MessageEvent<unknown>;

export const connectEvents = async (
  apiOrigin: string,
  provideToken: () => Promise<string | null>,
  { signal, afterEventId }: { signal?: AbortSignal; afterEventId?: number } = {},
): Promise<{
  socket: WebSocket;
  frames: string[];
  listen(onMessage: (message: SocketMessage) => void): () => void;
}> => {
  const token = await pTimeout(provideToken(), { milliseconds: TOKEN_TIMEOUT_MS, signal }).catch((cause: unknown) => {
    throw new Error("The live events token request failed.", { cause });
  });
  if (!token) throw new Error("The live events token request returned no token.");

  const url = new URL("/v1/events?transcripts=true", apiOrigin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  if (afterEventId !== undefined) url.searchParams.set("afterEventId", String(afterEventId));
  const socket = new WebSocket(url, [BEARER_SUBPROTOCOL, `${BEARER_SUBPROTOCOL}.${token}`]);

  const buffered: SocketMessage[] = [];
  const buffer = (message: SocketMessage): void => {
    buffered.push(message);
  };
  socket.addEventListener("message", buffer, { signal });
  const ready = await pEvent<"message", SocketMessage>(socket, "message", {
    timeout: HANDSHAKE_TIMEOUT_MS,
    signal,
    rejectionEvents: ["close", "error"],
    filter: ({ data }) => {
      if (typeof data !== "string") return false;
      const frame: unknown = JSON.parse(data);
      return EventsReadySchema.safeParse(frame).success || EventsResetSchema.safeParse(frame).success;
    },
  }).catch((cause: unknown) => {
    socket.removeEventListener("message", buffer);
    socket.close();
    throw new Error("The live events handshake failed.", { cause });
  });
  const frames = buffered
    .splice(0, buffered.indexOf(ready) + 1)
    .flatMap(({ data }) => (typeof data === "string" ? [data] : []));
  return {
    socket,
    frames,
    listen: (onMessage) => {
      socket.removeEventListener("message", buffer);
      for (const message of buffered.splice(0)) onMessage(message);
      socket.addEventListener("message", onMessage, { signal });
      return () => socket.removeEventListener("message", onMessage);
    },
  };
};

type FrameDecode = ReturnType<typeof decode<"EventFrameSchema">>;
type RunResult = { kind: "Failed"; error: unknown } | { kind: "Aborted" };

export const runEvents = async (
  apiOrigin: string,
  provideToken: () => Promise<string | null>,
  signal: AbortSignal,
  onFrame: (text: string, decoded: FrameDecode | null) => void,
): Promise<RunResult> => {
  let afterEventId: number | undefined;
  const deliver = (text: string): void => {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      onFrame(text, null);
      return;
    }
    const decoded = decode("EventFrameSchema", value);
    if (decoded.success) {
      const event = decoded.data;
      if (event.event === "EventsReady" || event.event === "EventsReset") afterEventId = event.lastEventId;
      else if ("eventId" in event && typeof event.eventId === "number") afterEventId = event.eventId;
    }
    onFrame(text, decoded);
  };
  const onMessage = ({ data }: SocketMessage): void => {
    if (!signal.aborted && typeof data === "string") deliver(data);
  };

  let socket: WebSocket | undefined;
  try {
    while (!signal.aborted) {
      const connected = await pRetry(
        async () => {
          const attempt = await connectEvents(apiOrigin, provideToken, { signal, afterEventId });
          socket = attempt.socket;
          return attempt;
        },
        { retries: 9, factor: 2, minTimeout: 1000, maxTimeout: 30000, signal },
      ).catch((error: unknown): RunResult => (signal.aborted ? { kind: "Aborted" } : { kind: "Failed", error }));
      if ("kind" in connected) return connected;
      if (signal.aborted) break;

      const accepted = connected.socket;
      const closed = pEvent(accepted, "close", { rejectionEvents: [], signal }).catch((cause: unknown) => {
        if (!signal.aborted) throw cause;
      });
      for (const frame of connected.frames) {
        if (signal.aborted) break;
        deliver(frame);
      }
      if (signal.aborted) break;
      await closed.finally(connected.listen(onMessage));
      if (!signal.aborted) socket = undefined;
    }
    return { kind: "Aborted" };
  } finally {
    socket?.close();
  }
};
