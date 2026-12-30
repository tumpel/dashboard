import { z } from "zod";
import {
  ApiFailure,
  type SubscriptionEndReason,
  type SubscriptionPauseReason,
  type SubscriptionSummary,
} from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import { relativeTime } from "./fleet.ts";
import { progressOf, type WorkProgress } from "./preview-contract.ts";

export const WORK_FILTERS = ["Open", "Ended"] as const;
export type WorkFilter = (typeof WORK_FILTERS)[number];

export const CrewsSearchSchema = z.object({
  search: z.array(z.string()).catch([]).default([]),
  work: z.array(z.enum(WORK_FILTERS)).catch([]).default([]),
});

export const workTitle = (work: SubscriptionSummary, now: number): string =>
  progressOf(work)?.title ?? work.goal ?? `Work started ${relativeTime(work.createdAt, now)}`;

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

export const pauseWording = (reason: SubscriptionPauseReason): { title: string; detail: string } =>
  reason.kind === "ByRequest"
    ? { title: "The crew waits for you", detail: reason.message }
    : { title: "The crew stopped", detail: PAUSE_REASONS[reason.kind] };

export const progressText = ({ done, total, blocked }: WorkProgress): string => {
  if (total === 0) return "No tasks yet";
  return blocked === 0 ? `${done} of ${total} done` : `${done} of ${total} done, ${blocked} blocked`;
};
