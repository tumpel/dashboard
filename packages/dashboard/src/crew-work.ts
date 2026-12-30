import { SubscriptionStateSchema } from "@tumpel/schemas";
import { z } from "zod";
import {
  ApiFailure,
  type SubscriptionEndReason,
  type SubscriptionPauseReason,
  type SubscriptionSummary,
  type TumpelApi,
} from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import type { WorkFilter } from "./crew-queries.ts";
import { relativeTime } from "./fleet.ts";
import { readKeptPage } from "./triggers.ts";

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
