import type { SubscriptionSettings, SubscriptionSettingsSet } from "./api/port.ts";

export type WakeEvent = SubscriptionSettingsSet["events"][number];
export type ListedEvent = SubscriptionSettings["events"][number];

export interface WakeText {
  label: string;
  hint: string;
}

const FAILURES = ["TurnFailed", "SessionFailed"] as const;
type Failure = (typeof FAILURES)[number];
export type ChoosableEvent = Exclude<WakeEvent, Failure>;

export const ALWAYS_WAKES: WakeText[] = [
  { label: "A turn fails", hint: "Also when Tumpel tries the same turn again." },
  { label: "A session fails", hint: "It can't go on." },
  {
    label: "A session has no next turn",
    hint: "Its last turn ended and nothing starts another one. It is done, or it waits for someone.",
  },
  {
    label: "A trigger can't wake a session",
    hint: "Tumpel refused the turn, so the session still waits.",
  },
  {
    label: "A condition it set is met, or may be",
    hint: "A foreman can set conditions on a session it started. Tumpel checks them after each finished turn.",
  },
];

export const WAKE_TEXTS: Record<ChoosableEvent, WakeText> = {
  QuestionAsked: {
    label: "A session asks a question",
    hint: "It paused its own work and waits for an answer.",
  },
  SubscriptionEnded: {
    label: "Another foreman's work ends",
    hint: "Its goal was met, its time ran out, or its session was archived or failed.",
  },
  SubscriptionPaused: {
    label: "Another foreman's work is paused",
    hint: "By a person, by itself, or because too much failed.",
  },
  TurnStarted: {
    label: "A turn starts",
    hint: "An agent begins on a prompt.",
  },
  TurnCompleted: {
    label: "A turn finishes",
    hint: "This wakes a foreman most often, even when the session goes on by itself.",
  },
  SessionIdle: {
    label: "A session goes idle",
    hint: "A turn ended and no prompt waits. A trigger can still start the next turn.",
  },
  SessionStopped: {
    label: "A session stops",
    hint: "Its box is gone and its files are saved. The next prompt starts it again.",
  },
  SessionArchived: {
    label: "A session is archived",
    hint: "It takes no more prompts.",
  },
  StartRefused: {
    label: "A start or a prompt is refused",
    hint: "For example because every host is full.",
  },
  CapacityAvailable: {
    label: "A host has room again",
    hint: "After a prompt was refused because there was no room.",
  },
  SoftLimitPassed: {
    label: "Requests come close to a limit",
    hint: "One of its sessions sends the most. Nothing is refused yet.",
  },
  WakeTriggersNearLimit: {
    label: "Triggers come close to a limit",
    hint: "Many triggers wait to wake its sessions. Nothing is refused yet.",
  },
};

export const WAKE_GROUPS: { title: string; events: ChoosableEvent[] }[] = [
  { title: "Questions and results", events: ["QuestionAsked", "SubscriptionEnded", "SubscriptionPaused"] },
  {
    title: "Each step of a session",
    events: ["TurnStarted", "TurnCompleted", "SessionIdle", "SessionStopped", "SessionArchived"],
  },
  {
    title: "Room and limits",
    events: ["StartRefused", "CapacityAvailable", "SoftLimitPassed", "WakeTriggersNearLimit"],
  },
];

const CHOOSABLE = WAKE_GROUPS.flatMap(({ events }) => events);

export const chosenOf = (events: readonly ListedEvent[]): ChoosableEvent[] =>
  CHOOSABLE.filter((event) => events.includes(event));

export const withChoice = (events: readonly WakeEvent[], event: ChoosableEvent, chosen: boolean): WakeEvent[] => [
  ...new Set([...events.filter((each) => each !== event), ...(chosen ? [event] : []), ...FAILURES]),
];
