import assert from "node:assert/strict";
import { test } from "node:test";
import { type LimitsProfile, patchOf, rowsOf, TIERS, tenantRows, wrongNumber } from "../src/limits.ts";

const rate = (perMinute: number, burst: number) => ({ perMinute, burst });
const profile = (hardWrites: number): LimitsProfile => ({
  writes: { soft: rate(20, 50), hard: rate(hardWrites, hardWrites) },
  reads: { soft: rate(70, 270), hard: rate(120, 450) },
  webhookDeliveries: { soft: rate(160, 340), hard: rate(270, 570) },
  hostFrames: { soft: rate(220, 300), hard: rate(370, 500) },
  usage: [
    { measure: "RowsWritten", window: "Hour", soft: 50_000, hard: 90_000 },
    { measure: "RowsRead", window: "Hour", soft: 60_000, hard: 100_000 },
  ],
  wakeTriggersPerSession: { soft: 18, hard: 30 },
  wakeTriggersPerTenant: { soft: 70, hard: 120 },
});

const patchFor = (key: string, soft: number[], hard: number[]) => {
  const row = rowsOf(profile(40)).find((listed) => listed.key === key);
  assert.ok(row);
  return patchOf(profile(40), { ...row, soft, hard });
};

test("a change sends one limit whole, and a usage budget together with the budgets beside it", () => {
  assert.deepEqual(patchFor("writes", [30, 60], [40, 90]), {
    writes: { soft: rate(30, 60), hard: rate(40, 90) },
  });
  assert.deepEqual(patchFor("wakeTriggersPerTenant", [80], [120]), { wakeTriggersPerTenant: { soft: 80, hard: 120 } });
  assert.deepEqual(patchFor("RowsRead-Hour", [70_000], [100_000]), {
    usage: [
      { measure: "RowsWritten", window: "Hour", soft: 50_000, hard: 90_000 },
      { measure: "RowsRead", window: "Hour", soft: 70_000, hard: 100_000 },
    ],
  });
});

test("a limit that the ceiling lowers shows what the Owner set and what counts", () => {
  const deployment = {
    defaultTier: "Free",
    free: profile(40),
    configured: profile(40),
    ceiling: profile(120),
  } as const;
  const own = { writes: { soft: rate(20, 50), hard: rate(200, 200) } };

  const [writes, reads] = tenantRows(profile(120), own, deployment, TIERS.Configured);

  assert.deepEqual(writes?.row.hard, [120, 120]);
  assert.deepEqual(writes?.notes, [
    "An Owner set hard 200 per minute, 200 at once. The Configured ceiling lowers it.",
    "Configured defaults: hard 40 per minute, 40 at once",
  ]);
  assert.deepEqual(reads?.notes, []);
});

test("usage budgets are read-only while one of them is unknown, because a save would drop it", () => {
  const usage: LimitsProfile["usage"] = [
    ...profile(40).usage,
    { measure: "Unrecognised", window: "Hour", soft: 1, hard: 2 },
  ];
  const editable = rowsOf({ ...profile(40), usage }).filter((row) => row.editable);
  assert.deepEqual(
    editable.map(({ key }) => key),
    ["writes", "reads", "webhookDeliveries", "hostFrames", "wakeTriggersPerSession", "wakeTriggersPerTenant"],
  );
});

test("a number is refused when it is not whole, above the maximum, or a soft one above the hard one", () => {
  assert.equal(wrongNumber("40", "soft", 70, 40), null);
  assert.equal(wrongNumber("1.5", "hard", 70, 1), "Enter a whole number of 1 or more.");
  assert.equal(wrongNumber("71", "hard", 70, 71), "Enter 70 or less.");
  assert.equal(wrongNumber("60", "soft", 70, 40), "Enter 40 or less, or raise the hard number too.");
  assert.equal(wrongNumber("9000000", "hard", null, 9_000_000), null);
});
