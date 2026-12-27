import type { components } from "@tumpel/openapi/paths";
import { SessionPatchSchema } from "@tumpel/schemas";
import type { SessionSummary, SessionView, TurnSummary } from "./api/port.ts";
import { formatMib, wholeNumberOf } from "./fleet.ts";

const LIMITS = { min: 512, default: 2048, max: 65_536 } satisfies Record<
  string,
  components["schemas"]["BoxMemoryLimit"]
>;
const LITTLE_ROOM = 0.9;
const FULL = 0.95;
const REPORT_WAIT_MS = 30_000;

export const DEFAULT_BOX_MIB = LIMITS.default;
export const BOX_MEMORY_RANGE = `${LIMITS.min} to ${formatMib(LIMITS.max)}`;
export const BOX_MEMORY_RULE = `Enter a whole number from ${BOX_MEMORY_RANGE}.`;

export const typedBoxMib = (text: string): number | null => wholeNumberOf(text, SessionPatchSchema.shape.boxMemoryMib);

export type MemoryLevel = "Fine" | "LittleRoom" | "Full" | "RanOut" | "AtTheLimit" | "MoreThanReserved";

const levelOf = (usedMib: number, reservedMib: number): "Fine" | "LittleRoom" | "Full" => {
  if (usedMib >= reservedMib * FULL) return "Full";
  return usedMib >= reservedMib * LITTLE_ROOM ? "LittleRoom" : "Fine";
};

export const turnLevel = (turn: TurnSummary, usedMib: number, reservedMib: number): MemoryLevel => {
  const level = levelOf(usedMib, reservedMib);
  const outOfMemory = turn.state === "Failed" && turn.reason === "HarnessOutOfMemory";
  return level === "Full" && outOfMemory ? "RanOut" : level;
};

export const personaLevel = (usedMib: number, reservedMib: number): MemoryLevel => {
  if (usedMib > reservedMib) return "MoreThanReserved";
  const level = levelOf(usedMib, reservedMib);
  return level === "Full" ? "AtTheLimit" : level;
};

export const ranOutAt = (turn: TurnSummary): number | undefined => {
  const { usedMib, reservedMib = 0 } = turn.boxMemory ?? {};
  if (usedMib === undefined || turnLevel(turn, usedMib, reservedMib) !== "RanOut") return undefined;
  return reservedMib;
};

export const awaitsMemory = (turn: TurnSummary, now: number): boolean =>
  (turn.state === "Completed" || turn.state === "Failed") &&
  turn.boxMemory !== undefined &&
  turn.boxMemory.usedMib === undefined &&
  now - turn.updatedAt < REPORT_WAIT_MS;

const BOX_IS_UP: ReadonlySet<SessionSummary["state"]> = new Set(["Starting", "Running", "Idle", "Stopping"]);

export const boxIsUp = ({ state }: SessionSummary): boolean => BOX_IS_UP.has(state);

export const boxNowMib = ({ session, turns }: Pick<SessionView, "session" | "turns">): number | undefined => {
  if (!boxIsUp(session) || !("boxId" in session)) return undefined;
  return turns.items.find((turn) => turn.boxId === session.boxId && turn.boxMemory !== undefined)?.boxMemory
    ?.reservedMib;
};

const needOf = (turn: TurnSummary): { mib: number; hint: string }[] => {
  const { usedMib, reservedMib = 0 } = turn.boxMemory ?? {};
  if (usedMib === undefined) return [];
  const level = turnLevel(turn, usedMib, reservedMib);
  const box = formatMib(reservedMib);
  if (level === "RanOut")
    return [{ mib: reservedMib, hint: `A turn ran out at ${box}, so its work needs more than that.` }];
  if (level === "Full")
    return [{ mib: reservedMib, hint: `A turn filled its box of ${box}, so its work may need more than that.` }];
  return [{ mib: usedMib, hint: `The heaviest turn used ${formatMib(usedMib)}. A box needs more than that.` }];
};

export const memoryHint = (turns: readonly TurnSummary[]): string =>
  turns.flatMap(needOf).toSorted((left, right) => right.mib - left.mib)[0]?.hint ?? `From ${BOX_MEMORY_RANGE}.`;
