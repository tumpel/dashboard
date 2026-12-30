import { z } from "zod";

const WorkerStateSchema = z.enum(["Ready", "Connecting", "Reconnecting", "Failed"]);

export const WorkerMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("Attached"), state: WorkerStateSchema }),
  z.object({ kind: z.literal("TokenRequest") }),
  z.object({ kind: z.literal("Frame"), text: z.string() }),
  z.object({ kind: z.literal("Lost") }),
  z.object({ kind: z.literal("Failed") }),
]);

export type WorkerMessage = z.infer<typeof WorkerMessageSchema>;
export type WorkerState = z.infer<typeof WorkerStateSchema>;
export const TokenReplySchema = z.string().nullable();
export const eventLockName = (name: string): string => `tumpel.events.${name}`;
