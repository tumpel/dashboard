import type { TriggerStartRefused } from "./api/port.ts";

export type SmartCondition =
  | { judge: "Arbiter"; arbiterId: string; condition: string }
  | { judge: "Regex"; pattern: string }
  | { judge: "Unrecognised" };

export interface SmartSubscription {
  foremanSessionId: string;
  sessionId: string;
  conditions: SmartCondition[];
  createdAt: number;
  updatedAt: number;
}

export type ConditionVerdict =
  | { verdict: "Yes" | "No"; condition: SmartCondition }
  | { verdict: "Unsure"; condition: SmartCondition; detail: string }
  | { verdict: "Unrecognised"; condition: SmartCondition };

interface EventEnvelope {
  eventId: number;
  tenantId: string;
  sessionId: string;
  createdAt: number;
}

export type TurnJudged = EventEnvelope & {
  event: "TurnJudged";
  turnId: string;
  foremanSessionId: string;
  atRest: boolean;
  verdicts: ConditionVerdict[];
};

export type SessionNews =
  | (EventEnvelope & { event: "SessionAtRest"; turnId: string })
  | (EventEnvelope & { event: "QuestionAsked"; subscriptionId: string; question: string })
  | (TriggerStartRefused & { sessionId: string });

export type SessionEvent = TurnJudged | SessionNews;

const isSame = (left: SmartCondition, right: SmartCondition): boolean => {
  if (left.judge === "Arbiter")
    return right.judge === "Arbiter" && left.arbiterId === right.arbiterId && left.condition === right.condition;
  return left.judge === "Regex" && right.judge === "Regex" && left.pattern === right.pattern;
};

const newestFirst = <T extends SessionEvent>(events: readonly T[]): T[] =>
  [...events].sort((left, right) => right.eventId - left.eventId);

export type LatestVerdict = { verdict: ConditionVerdict; turnId: string; at: number };

export const latestVerdict = (
  events: readonly SessionEvent[],
  foremanSessionId: string,
  condition: SmartCondition,
): LatestVerdict | undefined => {
  for (const event of newestFirst(events)) {
    if (event.event !== "TurnJudged" || event.foremanSessionId !== foremanSessionId) continue;
    const verdict = event.verdicts.find((each) => isSame(each.condition, condition));
    if (verdict !== undefined) return { verdict, turnId: event.turnId, at: event.createdAt };
  }
  return undefined;
};

export const newsOf = (events: readonly SessionEvent[]): SessionNews[] =>
  newestFirst(events.filter((event) => event.event !== "TurnJudged"));
