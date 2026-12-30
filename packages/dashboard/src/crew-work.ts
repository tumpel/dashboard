import { SubscriptionStateSchema } from "@tumpel/schemas";
import { z } from "zod";
import {
  ApiFailure,
  type Steer,
  type SubscriptionEndReason,
  type SubscriptionPauseReason,
  type SubscriptionSummary,
  type TurnSummary,
} from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import type { WorkFilter } from "./crew-queries.ts";
import { relativeTime } from "./fleet.ts";
import type { EventOf } from "./triggers.ts";

export const WORK_FILTERS = SubscriptionStateSchema.options;

export const CrewsSearchSchema = z.object({
  search: z.array(z.string()).catch([]).default([]),
  work: z.array(SubscriptionStateSchema).catch([]).default([]),
});

export const workFilterOf = ({ state }: SubscriptionSummary): WorkFilter =>
  state === "Unrecognised" ? "Active" : state;

export const workTitle = (work: SubscriptionSummary, now: number): string =>
  work.goal ?? `Work started ${relativeTime(work.createdAt, now)}`;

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

export const isQuestion = (
  { subscriptionId, reason }: Pick<PausedWork, "subscriptionId" | "reason">,
  asked: readonly Pick<EventOf<"QuestionAsked">, "subscriptionId" | "question">[],
): boolean =>
  reason.kind === "ByRequest" &&
  asked.some((event) => event.subscriptionId === subscriptionId && event.question === reason.message);

export const answeredAt = (
  { pausedAt }: Pick<PausedWork, "pausedAt">,
  turns: readonly { sender?: TurnSummary["sender"]; createdAt: number }[],
  steers: readonly Pick<Steer, "state" | "createdAt">[],
): number | undefined =>
  [...turns.filter(({ sender }) => sender?.kind === "Person"), ...steers.filter(({ state }) => state !== "TurnEnded")]
    .map(({ createdAt }) => createdAt)
    .filter((createdAt) => createdAt > Date.parse(pausedAt))
    .toSorted((left, right) => right - left)[0];

export const pauseWording = (reason: SubscriptionPauseReason): { title: string; detail: string } =>
  reason.kind === "ByRequest"
    ? { title: "The crew is paused", detail: reason.message }
    : { title: "The crew stopped", detail: PAUSE_REASONS[reason.kind] };
