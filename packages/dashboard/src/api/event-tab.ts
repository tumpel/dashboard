import { decode } from "@tumpel/schemas";
import type { TokenLookup } from "../auth/oauth.ts";
import { readSignIns } from "../auth/token-store.ts";
import { WorkerMessageSchema } from "./event-messages.ts";
import type { EventListener } from "./port.ts";

export const followEvents = (
  apiOrigin: string,
  tenantId: string,
  accessToken: (tenantId: string) => Promise<TokenLookup>,
  notify: (unrecognised: unknown[]) => void,
  listener: EventListener,
): (() => void) => {
  const signIn = readSignIns()[tenantId];
  if (signIn === undefined || typeof SharedWorker === "undefined") return () => undefined;
  const { email, signedInAt } = signIn;
  const name = JSON.stringify([apiOrigin, tenantId, email, signedInAt]);
  const { port } = new SharedWorker(new URL("./event-worker.ts", import.meta.url), { type: "module", name });
  let attached = true;
  let waitingForReady = false;

  const isCurrent = (): boolean => {
    const current = readSignIns()[tenantId];
    return attached && current?.email === email && current.signedInAt === signedInAt;
  };
  const answerToken = async (reply: MessagePort): Promise<void> => {
    try {
      const lookup = isCurrent() ? await accessToken(tenantId) : null;
      reply.postMessage(lookup?.kind === "Token" && isCurrent() ? lookup.token : null);
    } finally {
      reply.close();
    }
  };

  port.onmessage = ({ data, ports }: MessageEvent<unknown>) => {
    const message = WorkerMessageSchema.safeParse(data);
    if (!message.success) return listener.onGap();
    if (message.data.kind === "TokenRequest") {
      const reply = ports[0];
      if (reply !== undefined) void answerToken(reply);
      return;
    }
    if (!isCurrent()) return;
    if (message.data.kind === "Attached") {
      waitingForReady = !message.data.ready;
      return;
    }
    if (message.data.kind === "Failed") return listener.onGap();
    let value: unknown;
    try {
      value = JSON.parse(message.data.text);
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

  return () => {
    attached = false;
    port.postMessage("Detach");
    port.close();
  };
};
