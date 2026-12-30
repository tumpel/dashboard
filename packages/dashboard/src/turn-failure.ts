import type { TurnSummary } from "./api/port.ts";

export type FailedTurn = Extract<TurnSummary, { state: "Failed" }>;

const FAILURES: Partial<Record<FailedTurn["reason"], { outcome: string; advice: string }>> = {
  TurnTimedOut: {
    outcome: "ran out of time",
    advice: "Its files are saved. Ask for a smaller step, or try the same prompt again.",
  },
  HarnessOutOfMemory: {
    outcome: "ran out of memory",
    advice: "Give the next box more memory in the details, or send lighter work.",
  },
  Evicted: {
    outcome: "stopped: the host ran short of memory",
    advice: "Its files are saved. Send the next prompt to go on from them, or try the same prompt again.",
  },
  Cancelled: {
    outcome: "was cancelled",
    advice: "Send the next prompt, or try the same prompt again.",
  },
};
const OTHER_FAILURE = { outcome: "failed", advice: "Fix what it names, then try the same prompt again." };

export const turnFailure = ({ reason }: FailedTurn): { outcome: string; advice: string } =>
  FAILURES[reason] ?? OTHER_FAILURE;
