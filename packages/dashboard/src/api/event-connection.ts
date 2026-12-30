import { decode, EventsReadySchema, EventsResetSchema } from "@tumpel/schemas";
import { pEvent } from "p-event";
import pRetry from "p-retry";
import pTimeout from "p-timeout";

export const TOKEN_TIMEOUT_MS = 5_000;
const HANDSHAKE_TIMEOUT_MS = 10_000;
const PING_EVERY_MS = 15_000;
const PONG_WITHIN_MS = 10_000;
const BEARER_SUBPROTOCOL = "tumpel.bearer";

type SocketMessage = MessageEvent<unknown>;

export const connectEvents = async (
  apiOrigin: string,
  provideToken: () => Promise<string | null>,
  { signal, afterEventId }: { signal?: AbortSignal; afterEventId?: number } = {},
): Promise<{ socket: WebSocket; frames: string[] }> => {
  const token = await pTimeout(provideToken(), { milliseconds: TOKEN_TIMEOUT_MS, signal }).catch((cause: unknown) => {
    throw new Error("The live events token request failed.", { cause });
  });
  if (!token) throw new Error("The live events token request returned no token.");

  const url = new URL("/v1/events?transcripts=true", apiOrigin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  if (afterEventId !== undefined) url.searchParams.set("afterEventId", String(afterEventId));
  const socket = new WebSocket(url, [BEARER_SUBPROTOCOL, `${BEARER_SUBPROTOCOL}.${token}`]);

  const frames: string[] = [];
  await pEvent<"message", SocketMessage>(socket, "message", {
    timeout: HANDSHAKE_TIMEOUT_MS,
    signal,
    rejectionEvents: ["close", "error"],
    filter: ({ data }) => {
      if (typeof data !== "string") return false;
      frames.push(data);
      const frame: unknown = JSON.parse(data);
      return EventsReadySchema.safeParse(frame).success || EventsResetSchema.safeParse(frame).success;
    },
  }).catch((cause: unknown) => {
    socket.close();
    throw new Error("The live events handshake failed.", { cause });
  });
  return { socket, frames };
};

const untilLost = async (socket: WebSocket, signal: AbortSignal): Promise<{ answeredPing: boolean }> => {
  const silent = Promise.withResolvers<void>();
  let answeredPing = false;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const pings = setInterval(() => {
    socket.send("ping");
    deadline = setTimeout(silent.resolve, PONG_WITHIN_MS);
  }, PING_EVERY_MS);
  socket.addEventListener("message", ({ data }: SocketMessage) => {
    if (data !== "pong" || deadline === undefined) return;
    clearTimeout(deadline);
    deadline = undefined;
    answeredPing = true;
  });
  try {
    await Promise.race([silent.promise, pEvent(socket, "close", { rejectionEvents: [], signal })]);
    return { answeredPing };
  } finally {
    clearInterval(pings);
    clearTimeout(deadline);
    socket.close();
  }
};

type FrameDecode = ReturnType<typeof decode<"EventFrameSchema">>;

export const runEvents = async (
  apiOrigin: string,
  provideToken: () => Promise<string | null>,
  signal: AbortSignal,
  onFrame: (text: string, decoded: FrameDecode | null) => void,
  onLost: () => void,
  onOpen?: (socket: WebSocket) => void,
): Promise<never> => {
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

  const follow = async (): Promise<void> => {
    const { socket, frames } = await connectEvents(apiOrigin, provideToken, { signal, afterEventId });
    frames.forEach(deliver);
    socket.addEventListener("message", ({ data }: SocketMessage) => {
      if (typeof data === "string" && data !== "pong") deliver(data);
    });
    onOpen?.(socket);
    const { answeredPing } = await untilLost(socket, signal);
    if (!answeredPing) throw new Error("The live events connection was lost before it answered a ping.");
  };

  for (;;) {
    await pRetry(follow, {
      retries: 9,
      factor: 2,
      minTimeout: 1000,
      maxTimeout: 30000,
      signal,
      onFailedAttempt: onLost,
    });
    onLost();
  }
};
