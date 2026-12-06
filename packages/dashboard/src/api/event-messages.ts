import { z } from "zod";

export const WorkerMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("Attached"), ready: z.boolean() }),
  z.object({ kind: z.literal("TokenRequest") }),
  z.object({ kind: z.literal("Frame"), text: z.string() }),
  z.object({ kind: z.literal("Failed") }),
]);

export type WorkerMessage = z.infer<typeof WorkerMessageSchema>;
export const TokenReplySchema = z.string().nullable();
export const eventLockName = (name: string): string => `tumpel.events.${name}`;
