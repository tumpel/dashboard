import type { TurnSummary } from "./api/port.ts";
import { WAKE_TEXTS } from "./wake-events.ts";

type SubscriptionSender = Extract<TurnSummary["sender"], { kind: "Subscription" }>;
export type DeliveredEvent = NonNullable<SubscriptionSender["events"]>[number];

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

const isListed = (event: DeliveredEvent["event"]): event is keyof typeof WAKE_TEXTS => event in WAKE_TEXTS;

export const eventText = ({ event }: DeliveredEvent): string =>
  OTHER_TEXTS[event] ?? (isListed(event) ? WAKE_TEXTS[event].label : "Something else happened");

export const eventTone = ({ event }: DeliveredEvent): EventTone => TONES[event] ?? "Plain";
