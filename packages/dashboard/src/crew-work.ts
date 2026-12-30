import type { InfiniteData, InvalidateQueryFilters, QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  ApiFailure,
  type SessionSummary,
  type Subscription,
  type SubscriptionEndReason,
  type SubscriptionPage,
  type SubscriptionPauseReason,
  type SubscriptionState,
  type SubscriptionSummary,
  type TumpelApi,
  type WorkProgress,
  type WorkReport,
  type WorkTask,
} from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import { relativeTime } from "./fleet.ts";
import { readKeptPage } from "./triggers.ts";

export const WORK_FILTERS = ["Open", "Ended"] as const;
export type WorkFilter = (typeof WORK_FILTERS)[number];

export type WorkState = Exclude<SubscriptionState, "Unrecognised">;

export const crewKeys = {
  crews: (tenantId: string) => [tenantId, "crews"] as const,
  crew: (tenantId: string, crewId: string | undefined) => [tenantId, "crews", crewId] as const,
  found: (tenantId: string, search: string) => [tenantId, "crews", "search", search] as const,
  work: (tenantId: string) => [tenantId, "work"] as const,
  workLists: (tenantId: string) => [tenantId, "work", "crew"] as const,
  crewWork: (tenantId: string, crewId: string | undefined) => [tenantId, "work", "crew", crewId] as const,
  workOf: (tenantId: string, crewId: string, state: WorkState) => [tenantId, "work", "crew", crewId, state] as const,
  workItems: (tenantId: string) => [tenantId, "work", "item"] as const,
  workItem: (tenantId: string, subscriptionId: string) => [tenantId, "work", "item", subscriptionId] as const,
  workSessions: (tenantId: string) => [tenantId, "workSessions"] as const,
  openFailedSessions: (tenantId: string) => [tenantId, "workSessions", "openFailed"] as const,
  workSessionsOf: (tenantId: string, crewTags: readonly string[]) =>
    [tenantId, "workSessions", "of", crewTags] as const,
};

export const staleWorkOf = (
  queryClient: QueryClient,
  tenantId: string,
  sessionId: string,
): InvalidateQueryFilters[] => [
  ...queryClient
    .getQueriesData<InfiniteData<SubscriptionPage>>({ queryKey: crewKeys.workLists(tenantId) })
    .filter(
      ([, data]) =>
        data === undefined || data.pages.some((page) => page.items.some((item) => item.sessionId === sessionId)),
    )
    .map(([queryKey]): InvalidateQueryFilters => ({ queryKey, exact: true })),
  ...queryClient
    .getQueriesData<Subscription>({ queryKey: crewKeys.workItems(tenantId) })
    .filter(([, data]) => data === undefined || data.sessionId === sessionId)
    .map(([queryKey]): InvalidateQueryFilters => ({ queryKey, exact: true })),
];

export const CrewsSearchSchema = z.object({
  search: z.array(z.string()).catch([]).default([]),
  work: z.array(z.enum(WORK_FILTERS)).catch([]).default([]),
});

export const workTitle = (work: Pick<SubscriptionSummary, "progress" | "goal" | "createdAt">, now: number): string =>
  work.progress?.title ?? work.goal ?? `Work started ${relativeTime(work.createdAt, now)}`;

export const orderOpenWork = <T extends Pick<SubscriptionSummary, "subscriptionId">>(
  paused: readonly T[],
  active: readonly T[],
): T[] => {
  const seen = new Set(paused.map(({ subscriptionId }) => subscriptionId));
  return [...paused, ...active.filter(({ subscriptionId }) => !seen.has(subscriptionId))];
};

export const workStandsOpen = (
  work: Pick<SubscriptionSummary, "state">,
  landed: boolean,
  failedCount: number,
): boolean => landed || work.state === "Paused" || failedCount > 0;

export const failedSessionsOf = <T extends Pick<SessionSummary, "tags">>(
  work: Pick<SubscriptionSummary, "state" | "crewTags">,
  failedSessions: readonly T[],
): T[] => {
  if (work.state === "Ended" || work.crewTags.length === 0) return [];
  return failedSessions.filter((session) => work.crewTags.every((tag) => session.tags.includes(tag)));
};

export const progressOfReport = (report: WorkReport): WorkProgress => ({
  title: report.title,
  reportedAt: report.reportedAt,
  total: report.tasks.length,
  done: report.tasks.filter(({ state }) => state === "Done").length,
  blocked: report.tasks.filter(({ state }) => state === "Blocked").length,
});

export const workSummaryOf = (work: Subscription): SubscriptionSummary =>
  work.report === undefined ? work : { ...work, progress: progressOfReport(work.report) };

export const foremanLabel =
  (workTitleText: string | undefined) =>
  (title: string): string => {
    if (workTitleText === undefined) return `Foreman: ${title}`;
    const [own, work] = [title.toLowerCase(), workTitleText.toLowerCase()];
    return work !== "" && (own.includes(work) || work.includes(own)) ? "Open foreman" : `Foreman: ${title}`;
  };

export const progressParts = ({
  done,
  total,
  blocked,
}: Pick<WorkProgress, "done" | "total" | "blocked">): { done: string; blocked?: string } => {
  if (total === 0) return { done: "No tasks yet" };
  return { done: `${done} of ${total} done`, ...(blocked > 0 && { blocked: `, ${blocked} blocked` }) };
};

export const progressText = (progress: Pick<WorkProgress, "done" | "total" | "blocked">): string => {
  const { done, blocked } = progressParts(progress);
  return blocked === undefined ? done : `${done}${blocked}`;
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

export type PauseRead = { kind: "NoQuestion" | "Unanswered" | "Unknown" } | { kind: "Answered"; at: number };

export const readPause = async (
  api: Pick<TumpelApi, "listEvents" | "listOlderTurns" | "listSteers">,
  { sessionId, subscriptionId, cursorEventId, pausedAt }: Omit<PausedWork, "reason">,
  message: string,
): Promise<PauseRead> => {
  const { events } = await readKeptPage(api.listEvents, {
    afterEventId: cursorEventId,
    event: ["QuestionAsked"],
    sessionId,
  });
  const asked = events.some(
    (event) => event.event === "QuestionAsked" && event.subscriptionId === subscriptionId && event.question === message,
  );
  if (!asked) return { kind: "NoQuestion" };
  const since = Date.parse(pausedAt);
  const { items: turns } = await api.listOlderTurns(sessionId);
  const sent = turns.find(({ sender, createdAt }) => sender?.kind === "Person" && createdAt > since);
  if (sent !== undefined) return { kind: "Answered", at: sent.createdAt };
  const asking = turns.find(({ createdAt }) => createdAt <= since);
  if (asking === undefined) return { kind: "Unknown" };
  const steers = await api.listSteers(asking.turnId);
  const steer = steers.findLast(({ state, createdAt }) => state !== "TurnEnded" && createdAt > since);
  if (steer !== undefined) return { kind: "Answered", at: steer.createdAt };
  return { kind: asking === turns[0] ? "Unanswered" : "Unknown" };
};

export const pauseWording = (reason: SubscriptionPauseReason): { title: string; detail: string } =>
  reason.kind === "ByRequest"
    ? { title: "The crew is paused", detail: reason.message }
    : { title: "The crew stopped", detail: PAUSE_REASONS[reason.kind] };
