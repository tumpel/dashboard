import { z } from "zod";
import type { Subscription, SubscriptionSummary, TurnSummary } from "./api/port.ts";

const TitledSchema = z.object({ title: z.string().min(1) });
export const titleOf = (item: unknown): string | undefined => TitledSchema.safeParse(item).data?.title;

const ToolOutcomeSchema = z.object({ failed: z.boolean(), text: z.string().optional(), isCut: z.boolean() });
export type ToolOutcome = z.infer<typeof ToolOutcomeSchema>;
const ToolDetailSchema = z.object({
  description: z.string().optional(),
  argumentName: z.string().optional(),
  outcome: ToolOutcomeSchema.optional(),
  result: z.string().optional(),
});
export type ToolDetail = z.infer<typeof ToolDetailSchema>;
export const toolDetailOf = (part: unknown): ToolDetail => ToolDetailSchema.safeParse(part).data ?? {};

const TurnWorkSchema = z.object({
  startedAt: z.string(),
  endedAt: z.string(),
  toolCalls: z.number().optional(),
  failedToolCalls: z.number().optional(),
  answerLineSeq: z.number().optional(),
});
export type TurnWork = z.infer<typeof TurnWorkSchema>;
export const turnWorkOf = (turn: TurnSummary): TurnWork | undefined =>
  z.object({ work: TurnWorkSchema }).safeParse(turn).data?.work;

const CallerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("Person"), principalId: z.string() }),
  z.object({ kind: z.literal("Turn"), sessionId: z.string(), turnId: z.string() }),
]);
export type Caller = z.infer<typeof CallerSchema>;
export const cancelledByOf = (turn: TurnSummary): Caller | undefined =>
  z.object({ cancelledBy: CallerSchema }).safeParse(turn).data?.cancelledBy;

export const foldedIntoOf = (turn: TurnSummary): string | undefined =>
  z.object({ foldedInto: z.string() }).safeParse(turn).data?.foldedInto;

const WorkTaskSchema = z.object({
  title: z.string(),
  state: z.enum(["Open", "Blocked", "Done"]),
  url: z.string().optional(),
  note: z.string().optional(),
});
export type WorkTask = z.infer<typeof WorkTaskSchema>;
const WorkReportSchema = z.object({ title: z.string(), tasks: z.array(WorkTaskSchema), reportedAt: z.string() });
export type WorkReport = z.infer<typeof WorkReportSchema>;
export const reportOf = (work: Subscription): WorkReport | undefined =>
  z.object({ report: WorkReportSchema }).safeParse(work).data?.report;

const WorkProgressSchema = z.object({
  title: z.string(),
  total: z.number(),
  done: z.number(),
  blocked: z.number(),
  reportedAt: z.string(),
});
export type WorkProgress = z.infer<typeof WorkProgressSchema>;
export const progressOf = (work: SubscriptionSummary): WorkProgress | undefined =>
  z.object({ progress: WorkProgressSchema }).safeParse(work).data?.progress;

export type LiveState = "Live" | "Reconnecting" | "Stopped";
