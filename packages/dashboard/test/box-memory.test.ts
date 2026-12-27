import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionView, TurnSummary } from "../src/api/port.ts";
import { awaitsMemory, boxNowMib, memoryHint, personaLevel, ranOutAt, turnLevel } from "../src/box-memory.ts";
import { formatMib } from "../src/fleet.ts";

const turn = (usedMib: number | undefined, reservedMib: number, more: Partial<TurnSummary> = {}) =>
  ({
    turnId: "trn_a",
    boxId: "box_a",
    state: "Completed",
    createdAt: 1_000,
    updatedAt: 2_000,
    boxMemory: { reservedMib, ...(usedMib !== undefined && { usedMib }) },
    ...more,
  }) as TurnSummary;

const outOfMemory = { state: "Failed", reason: "HarnessOutOfMemory" } as const;

test("a turn has little room from 90% of its box and filled it from 95%", () => {
  const levelAt = (usedMib: number) => turnLevel(turn(usedMib, 1000), usedMib, 1000);
  assert.deepEqual([899, 900, 949, 950].map(levelAt), ["Fine", "LittleRoom", "LittleRoom", "Full"]);
});

test("a turn ran out of its box only when it filled the box", () => {
  assert.equal(ranOutAt(turn(2048, 2048, outOfMemory)), 2048);
  assert.equal(ranOutAt(turn(600, 2048, outOfMemory)), undefined);
  assert.equal(ranOutAt(turn(undefined, 2048, outOfMemory)), undefined);
  assert.equal(ranOutAt(turn(2048, 2048)), undefined);
});

test("a heaviest turn above what its persona reserves came from a larger box", () => {
  assert.deepEqual(
    [899, 900, 950, 1000, 1001].map((usedMib) => personaLevel(usedMib, 1000)),
    ["Fine", "LittleRoom", "AtTheLimit", "AtTheLimit", "MoreThanReserved"],
  );
});

test("an ended turn awaits its number for thirty seconds", () => {
  const failed = turn(undefined, 2048, outOfMemory);
  assert.equal(awaitsMemory(failed, 31_999), true);
  assert.equal(awaitsMemory(failed, 32_000), false);
  assert.equal(awaitsMemory(turn(700, 2048), 2_001), false);
  assert.equal(awaitsMemory(turn(undefined, 2048, { boxMemory: undefined }), 2_001), false);
});

test("the hint follows the turn that needs the most memory", () => {
  const used = turn(3000, 8192);
  const ranOut = turn(2048, 2048, outOfMemory);
  const filled = turn(4000, 4096);
  assert.equal(memoryHint([ranOut, used]), `The heaviest turn used ${formatMib(3_000)}. A box needs more than that.`);
  assert.equal(
    memoryHint([turn(900, 2048), ranOut]),
    `A turn ran out at ${formatMib(2_048)}, so its work needs more than that.`,
  );
  assert.equal(
    memoryHint([used, filled]),
    `A turn filled its box of ${formatMib(4_096)}, so its work may need more than that.`,
  );
  assert.equal(memoryHint([turn(undefined, 2048)]), `From 512 to ${formatMib(65_536)}.`);
});

test("the box of now is the one the session has, not the box of an older turn", () => {
  const view = (state: string, items: TurnSummary[]) =>
    ({ session: { state, boxId: "box_b" }, turns: { items } }) as Pick<SessionView, "session" | "turns">;
  const older = turn(900, 2048);
  const newer = turn(900, 4096, { boxId: "box_b" });
  assert.equal(boxNowMib(view("Idle", [newer, older])), 4096);
  assert.equal(boxNowMib(view("Idle", [older])), undefined);
  assert.equal(boxNowMib(view("Stopped", [newer])), undefined);
});
