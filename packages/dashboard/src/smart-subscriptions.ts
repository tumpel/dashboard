import type { SessionSummary, SessionView, TenantEvent } from "./api/port.ts";
import type { EventOf } from "./triggers.ts";

export type SmartSubscription = NonNullable<SessionView["smartSubscription"]>;
export type SmartCondition = SmartSubscription["conditions"][number];
export type ConditionVerdict = EventOf<"TurnJudged">["verdicts"][number];

export const SESSION_EVENTS = [
  "TurnJudged",
  "SessionAtRest",
  "QuestionAsked",
  "TriggerStartRefused",
] as const satisfies TenantEvent["event"][];
export type SessionEvent = EventOf<(typeof SESSION_EVENTS)[number]>;
export type SessionNews = Exclude<SessionEvent, { event: "TurnJudged" }>;

const newestFirst = <T extends SessionEvent>(events: readonly T[]): T[] =>
  [...events].sort((left, right) => right.eventId - left.eventId);

export type LatestVerdict = { verdict: ConditionVerdict; turnId: string; at: number };

export const latestVerdict = (
  events: readonly SessionEvent[],
  condition: SmartCondition,
): LatestVerdict | undefined => {
  const wanted = JSON.stringify(condition);
  for (const event of newestFirst(events)) {
    if (event.event !== "TurnJudged") continue;
    const verdict = event.verdicts.find((each) => JSON.stringify(each.condition) === wanted);
    if (verdict !== undefined) return { verdict, turnId: event.turnId, at: event.createdAt };
  }
  return undefined;
};

export const newsOf = (events: readonly SessionEvent[], startedBy: SessionSummary["startedBy"]): SessionNews[] =>
  newestFirst(
    events
      .filter((event) => event.event !== "TurnJudged")
      .filter(({ event }) => event !== "SessionAtRest" || startedBy.kind === "Turn"),
  );
