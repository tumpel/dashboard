import { EventsReadySchema, EventsResetSchema } from "@tumpel/schemas";
import { pEvent } from "p-event";

const TOKEN_TIMEOUT_MS = 5_000;
const HANDSHAKE_TIMEOUT_MS = 10_000;
const BEARER_SUBPROTOCOL = "tumpel.bearer";

export const connectEvents = async (
  apiOrigin: string,
  provideToken: () => Promise<string | null>,
): Promise<{ socket: WebSocket; handshake: string }> => {
  const deadline = AbortSignal.timeout(TOKEN_TIMEOUT_MS);
  const expired = pEvent(deadline, "abort");
  const token = await Promise.race([
    Promise.resolve().then(provideToken),
    expired.then(() => {
      throw deadline.reason;
    }),
  ])
    .finally(expired.cancel)
    .catch((cause: unknown) => {
      throw new Error("The live events token request failed.", { cause });
    });
  if (!token) throw new Error("The live events token request returned no token.");

  let socket: WebSocket;
  try {
    const url = new URL("/v1/events?transcripts=true", apiOrigin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(url, [BEARER_SUBPROTOCOL, `${BEARER_SUBPROTOCOL}.${token}`]);
  } catch (cause) {
    throw new Error("Opening the live events socket failed.", { cause });
  }

  const message = await pEvent<"message", MessageEvent<string>>(socket, "message", {
    timeout: HANDSHAKE_TIMEOUT_MS,
    rejectionEvents: ["close", "error"],
    filter: ({ data }) => {
      if (typeof data !== "string") return false;
      const frame: unknown = JSON.parse(data);
      return EventsReadySchema.safeParse(frame).success || EventsResetSchema.safeParse(frame).success;
    },
  }).catch((cause: unknown) => {
    socket.close();
    throw new Error("The live events handshake failed.", { cause });
  });
  return { socket, handshake: message.data };
};
