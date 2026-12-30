import { z } from "zod";
import {
  ApiFailure,
  type SessionSummary,
  type Steer,
  type SubscriptionEndReason,
  type SubscriptionPauseReason,
  type SubscriptionSummary,
  type WorkProgress,
  type WorkTask,
} from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import { relativeTime } from "./fleet.ts";
import type { SessionEvent } from "./smart-subscriptions.ts";
import { failureLabel } from "./turn-failure.ts";

export const WORK_FILTERS = ["Open", "Ended"] as const;
export type WorkFilter = (typeof WORK_FILTERS)[number];

export const CrewsSearchSchema = z.object({
  search: z.array(z.string()).catch([]).default([]),
  work: z.array(z.enum(WORK_FILTERS)).catch([]).default([]),
});

export const workTitle = (work: SubscriptionSummary, now: number): string =>
  work.progress?.title ?? work.goal ?? `Work started ${relativeTime(work.createdAt, now)}`;

export const orderOpenWork = (
  paused: readonly SubscriptionSummary[],
  active: readonly SubscriptionSummary[],
): SubscriptionSummary[] => {
  const seen = new Set(paused.map(({ subscriptionId }) => subscriptionId));
  return [...paused, ...active.filter(({ subscriptionId }) => !seen.has(subscriptionId))];
};

export const isFailedWorkSession = (session: SessionSummary): boolean =>
  session.state === "Failed" || failureLabel(session) !== undefined;

export const partitionWorkSessions = (
  sessions: readonly SessionSummary[],
  foremanSessionId: string,
): { failed: SessionSummary[]; open: SessionSummary[] } => {
  const failed: SessionSummary[] = [];
  const open: SessionSummary[] = [];
  for (const session of sessions) {
    if (isFailedWorkSession(session)) failed.push(session);
    else if (session.sessionId !== foremanSessionId) open.push(session);
  }
  return { failed, open };
};

export const workStandsOpen = (work: SubscriptionSummary, landed: boolean, failedCount: number): boolean =>
  landed || work.state === "Paused" || failedCount > 0;

export const foremanLabel =
  (workTitleText: string | undefined) =>
  (title: string): string => {
    if (workTitleText === undefined) return `Foreman: ${title}`;
    const [own, work] = [title.toLowerCase(), workTitleText.toLowerCase()];
    return work !== "" && (own.includes(work) || work.includes(own)) ? "Open foreman" : `Foreman: ${title}`;
  };

export const progressText = ({ done, total, blocked }: WorkProgress): string => {
  if (total === 0) return "No tasks yet";
  return blocked === 0 ? `${done} of ${total} done` : `${done} of ${total} done, ${blocked} blocked`;
};

const TASK_ORDER: readonly WorkTask["state"][] = ["Blocked", "Open", "Unrecognised", "Done"];
const SHOWN_WITHOUT_FOLD = 5;
const DONE_SHOWN = 2;

export const orderTasks = (tasks: readonly WorkTask[]): WorkTask[] =>
  TASK_ORDER.flatMap((state) => tasks.filter((task) => task.state === state));

export const visibleTasks = (tasks: readonly WorkTask[], ended: boolean): { shown: WorkTask[]; hidden: number } => {
  const waiting = tasks.filter(({ state }) => state !== "Done").length;
  const folds = tasks.length > SHOWN_WITHOUT_FOLD && tasks.length > waiting + DONE_SHOWN;
  if (!folds) return { shown: [...tasks], hidden: 0 };
  const limit = ended ? 0 : waiting + DONE_SHOWN;
  return { shown: tasks.slice(0, limit), hidden: tasks.length - limit };
};

export const cannotListByCrew = (error: unknown): boolean => {
  if (!(error instanceof ApiFailure) || error.failure.kind !== "Problem") return false;
  const { code, detail } = error.failure.problem;
  return code === "InvalidRequest" && detail.includes('Unrecognized key: "crewId"');
};

export const END_REASONS: Record<SubscriptionEndReason, string> = {
  GoalMet: "The goal was met.",
  Expired: "The time ran out before the goal was met.",
  SessionArchived: "The foreman session was archived.",
  SessionFailed: "The foreman session failed.",
  Unrecognised: UNRECOGNISED_LABEL,
};

const PAUSE_REASONS: Record<Exclude<SubscriptionPauseReason["kind"], "ByRequest">, string> = {
  CrewFailing: "Ten turns of the crew failed in a row. Open the failed sessions, fix the cause, then resume.",
  DeliveryFailed: "Three turns of the foreman failed in a row. Open the foreman to see why, then resume.",
  CreditExhausted: "The provider account ran out of credit. Add credit, then resume.",
  StartsRefused: "Ten starts by the foreman were refused in a row. Open the foreman to see why, then resume.",
  Unrecognised: UNRECOGNISED_LABEL,
};

export type PausedWork = Extract<SubscriptionSummary, { state: "Paused" }>;

export const isQuestion = ({ subscriptionId, reason }: PausedWork, events: readonly SessionEvent[]): boolean =>
  reason.kind === "ByRequest" &&
  events.some(
    (event) =>
      event.event === "QuestionAsked" && event.subscriptionId === subscriptionId && event.question === reason.message,
  );

export const answeredAt = (
  { pausedAt }: PausedWork,
  { lastTurn }: Pick<SessionSummary, "lastTurn">,
  steers: readonly Steer[],
): number | undefined =>
  [...(lastTurn.sender?.kind === "Person" ? [lastTurn] : []), ...steers.filter(({ state }) => state !== "TurnEnded")]
    .map(({ createdAt }) => createdAt)
    .filter((createdAt) => createdAt > Date.parse(pausedAt))
    .toSorted((left, right) => right - left)[0];

export const pauseWording = (reason: SubscriptionPauseReason): { title: string; detail: string } =>
  reason.kind === "ByRequest"
    ? { title: "The crew is paused", detail: reason.message }
    : { title: "The crew stopped", detail: PAUSE_REASONS[reason.kind] };
