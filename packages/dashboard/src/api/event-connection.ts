import { EventsReadySchema, EventsResetSchema } from "@tumpel/schemas";
import { pEvent } from "p-event";
import pTimeout from "p-timeout";

const TOKEN_TIMEOUT_MS = 5_000;
const HANDSHAKE_TIMEOUT_MS = 10_000;
const BEARER_SUBPROTOCOL = "tumpel.bearer";

export const connectEvents = async (
  apiOrigin: string,
  provideToken: () => Promise<string | null>,
): Promise<{ socket: WebSocket; frames: string[] }> => {
  const token = await pTimeout(provideToken(), { milliseconds: TOKEN_TIMEOUT_MS }).catch((cause: unknown) => {
    throw new Error("The live events token request failed.", { cause });
  });
  if (!token) throw new Error("The live events token request returned no token.");

  const url = new URL("/v1/events?transcripts=true", apiOrigin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(url, [BEARER_SUBPROTOCOL, `${BEARER_SUBPROTOCOL}.${token}`]);

  const frames: string[] = [];
  await pEvent<"message", MessageEvent<unknown>>(socket, "message", {
    timeout: HANDSHAKE_TIMEOUT_MS,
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
