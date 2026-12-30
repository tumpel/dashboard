import { EntityIdSchema, TenantEventTypeSchema } from "@tumpel/schemas";
import { z } from "zod";
import type { TurnSummary } from "./api/port.ts";
import { WAKE_TEXTS } from "./wake-events.ts";

const DeliveredEventSchema = z.object({
  eventId: z.number(),
  event: TenantEventTypeSchema,
  sessionId: EntityIdSchema.optional(),
  turnId: EntityIdSchema.optional(),
});
export type DeliveredEvent = z.infer<typeof DeliveredEventSchema>;
export type SubscriptionSender = Extract<TurnSummary["sender"], { kind: "Subscription" }> & {
  events?: DeliveredEvent[];
};

const SenderSchema = z.object({ kind: z.literal("Subscription"), events: z.array(DeliveredEventSchema) });

export const deliveredEvents = (sender: TurnSummary["sender"]): DeliveredEvent[] => {
  const read = SenderSchema.safeParse(sender);
  return read.success ? read.data.events : [];
};

export type EventTone = "Good" | "Bad" | "Asks" | "Plain";

const OTHER_TEXTS: Partial<Record<DeliveredEvent["event"], string>> = {
  TurnFailed: "A turn fails",
  SessionFailed: "A session fails",
  SessionAtRest: "A session has no next turn",
  TriggerStartRefused: "A trigger can't wake a session",
  TurnJudged: "A condition it set is met, or may be",
};

const TONES: Partial<Record<DeliveredEvent["event"], EventTone>> = {
  TurnCompleted: "Good",
  SubscriptionEnded: "Good",
  TurnFailed: "Bad",
  SessionFailed: "Bad",
  StartRefused: "Bad",
  TriggerStartRefused: "Bad",
  QuestionAsked: "Asks",
  SubscriptionPaused: "Asks",
};

const isListed = (event: string): event is keyof typeof WAKE_TEXTS => event in WAKE_TEXTS;

export const eventText = ({ event }: DeliveredEvent): string =>
  OTHER_TEXTS[event] ?? (isListed(event) ? WAKE_TEXTS[event].label : "Something else happened");

export const eventTone = ({ event }: DeliveredEvent): EventTone => TONES[event] ?? "Plain";
