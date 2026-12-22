import { SubscriptionStateSchema } from "@tumpel/schemas";
import { z } from "zod";
import type { SubscriptionEndReason, SubscriptionPauseReason, SubscriptionSummary } from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import type { WorkFilter } from "./crew-queries.ts";
import { relativeTime } from "./fleet.ts";

export const WORK_FILTERS = SubscriptionStateSchema.options;

export const CrewsSearchSchema = z.object({
  search: z.array(z.string()).catch([]).default([]),
  work: z.array(SubscriptionStateSchema).catch([]).default([]),
});

export const workFilterOf = ({ state }: SubscriptionSummary): WorkFilter =>
  state === "Unrecognised" ? "Active" : state;

export const workTitle = (work: SubscriptionSummary, now: number): string =>
  work.goal ?? `Work started ${relativeTime(work.createdAt, now)}`;

export const newestByCrew = (work: readonly SubscriptionSummary[]): Map<string, SubscriptionSummary> => {
  const newest = new Map<string, SubscriptionSummary>();
  for (const item of work) {
    if (item.crewId === undefined) continue;
    const held = newest.get(item.crewId);
    if (held === undefined || held.createdAt < item.createdAt) newest.set(item.crewId, item);
  }
  return newest;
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
