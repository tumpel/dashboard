import assert from "node:assert/strict";
import { test } from "node:test";
import type { MetricPoint } from "../src/api/port.ts";
import {
  bucketFor,
  bucketGrid,
  bucketLabel,
  bucketRows,
  bucketWindow,
  costByTurn,
  customRangeValid,
  entityColor,
  failureShare,
  fittingBuckets,
  formatValue,
  latestByGroup,
  memoryUsedShare,
  narrowTo,
  PERSONA_QUERIES,
  type PersonaQuery,
  modelRows,
  personaModelRows,
  personaRows,
  phaseWindow,
  placeOnGrid,
  resultFor,
  seriesQuery,
  sessionCost,
  sinceWindow,
  sortValueRows,
  spanFor,
  turnsQuery,
  waterfalls,
  windowFor,
} from "../src/metrics.ts";

const point = (bucketStart: string, sum: number): MetricPoint => ({
  bucketStart,
  count: 1,
  sum,
  min: sum,
  max: sum,
  p50: sum,
  p90: sum,
  p99: sum,
});

const NOW = Date.parse("2026-11-15T13:02:11Z");

test("the bucket is the smallest one that keeps the range under 500 buckets", () => {
  assert.equal(bucketFor(spanFor("6h", NOW), NOW, undefined), "Minute");
  assert.equal(bucketFor(spanFor("24h", NOW), NOW, undefined), "Hour");
  assert.equal(bucketFor(spanFor("7d", NOW), NOW, undefined), "Hour");
  assert.equal(bucketFor(spanFor("30d", NOW), NOW, undefined), "Day");
});

test("a chosen bucket that does not fit the range falls back to one that does", () => {
  const span = spanFor("24h", NOW);
  assert.deepEqual(fittingBuckets(span, NOW), ["Hour", "Day"]);
  assert.equal(bucketFor(span, NOW, "Minute"), "Hour");
  assert.equal(bucketFor(span, NOW, "Day"), "Day");
});

test("Minute buckets need a window that starts within 8 days, however short it is", () => {
  const nineDaysAgo = NOW - 9 * 86_400_000;
  assert.deepEqual(fittingBuckets({ from: nineDaysAgo, to: nineDaysAgo + 3_600_000 }, NOW), ["Hour", "Day"]);
  assert.deepEqual(fittingBuckets({ from: NOW - 3_600_000, to: NOW }, NOW), ["Minute", "Hour", "Day"]);
});

test("a custom range must end by now, start before it ends and start within 400 days", () => {
  const day = 86_400_000;
  assert.equal(customRangeValid({ from: NOW - day, to: NOW }, NOW), true);
  assert.equal(customRangeValid({ from: NOW - day, to: NOW + 1 }, NOW), false);
  assert.equal(customRangeValid({ from: NOW - day, to: NOW - day }, NOW), false);
  assert.equal(customRangeValid({ from: NOW - 401 * day, to: NOW }, NOW), false);
  assert.equal(customRangeValid({ from: Number.NaN, to: NOW }, NOW), false);
});

test("the window ends on the next whole minute and carries the browser's offset", () => {
  const now = Date.parse("2026-11-15T13:02:11Z");
  assert.deepEqual(windowFor("1h", now, 120), {
    from: "2026-11-15T14:03:00+02:00",
    to: "2026-11-15T15:03:00+02:00",
  });
  assert.deepEqual(windowFor("24h", now, -330), {
    from: "2026-11-14T07:33:00-05:30",
    to: "2026-11-15T07:33:00-05:30",
  });
});

test("a series query leaves out empty filters and keeps at most two groups", () => {
  const window = { from: "2026-11-15T14:00:00+01:00", to: "2026-11-15T15:00:00+01:00" };
  assert.deepEqual(seriesQuery(window, "Minute", [], []), { ...window, bucket: "Minute" });
  assert.deepEqual(seriesQuery(window, "Hour", ["harness:Codex"], ["hostId", "model", "outcome"]), {
    ...window,
    bucket: "Hour",
    filter: ["harness:Codex"],
    groupBy: ["hostId", "model"],
  });
});

test("narrowing to a group replaces the filters on its dimensions", () => {
  assert.deepEqual(narrowTo(["harness:Codex", "harness:PiDev", "outcome:Failed"], { harness: "ClaudeCode" }), [
    "outcome:Failed",
    "harness:ClaudeCode",
  ]);
  assert.equal(narrowTo([], { harness: "Other" }), null);
});

test("the turns behind a Day bucket span one day in the bucket's own offset", () => {
  assert.deepEqual(turnsQuery(bucketWindow("2026-11-15T00:00:00+02:00", "Day"), ["hostId:hst_a"], ""), {
    from: "2026-11-15T00:00:00+02:00",
    to: "2026-11-16T00:00:00+02:00",
    filter: ["hostId:hst_a"],
  });
  assert.deepEqual(turnsQuery(bucketWindow("2026-11-15T23:59:00-03:00", "Minute"), [], "next"), {
    from: "2026-11-15T23:59:00-03:00",
    to: "2026-11-16T00:00:00-03:00",
    cursor: "next",
  });
});

test("bucket labels read the wall clock of the answered offset", () => {
  assert.equal(bucketLabel("2026-11-15T14:00:00+01:00", "Hour"), "2026-11-15 14:00");
  assert.equal(bucketLabel("2026-11-15T00:00:00-05:00", "Day"), "2026-11-15");
});

test("rows hold one cell per series, newest bucket first, with gaps left empty", () => {
  const rows = bucketRows({
    metric: "turn.startup",
    unit: "s",
    bucket: "Hour",
    series: [
      { group: { harness: "Codex" }, points: [point("2026-11-15T13:00:00+01:00", 1)] },
      {
        group: { harness: "PiDev" },
        points: [point("2026-11-15T13:00:00+01:00", 2), point("2026-11-15T14:00:00+01:00", 3)],
      },
    ],
  });
  assert.deepEqual(
    rows.map((row) => [row.bucketStart, row.cells.map((cell) => cell?.sum)]),
    [
      ["2026-11-15T14:00:00+01:00", [undefined, 3]],
      ["2026-11-15T13:00:00+01:00", [1, 2]],
    ],
  );
});

test("values read in the metric's unit", () => {
  assert.equal(formatValue(0.42, "s", "p50"), "420 ms");
  assert.equal(formatValue(4.256, "s", "p90"), "4.26 s");
  assert.equal(formatValue(182_500, "uUSD", "Sum"), "$0.1825");
  assert.equal(formatValue(12_340_000, "uUSD", "Sum"), "$12.34");
  assert.equal(formatValue(12_345.6, "MiB", "Mean"), "12 346 MiB");
  assert.equal(formatValue(3.5, "{turn}", "Count"), "4");
});

const costPoint = (turnId: string, value: number, costBasis: string) => ({
  turnId,
  sessionId: "ses_a",
  at: "2026-11-15T14:00:00+01:00",
  value,
  dimensions: { costBasis },
});

test("cost splits billed from not billed, and a NotReported point leaves the turn unreported", () => {
  const tallies = costByTurn([
    costPoint("trn_1", 100, "Billed"),
    costPoint("trn_1", 50, "NotBilled"),
    costPoint("trn_2", 30, "NotBilled"),
    costPoint("trn_3", 0, "NotReported"),
    costPoint("trn_4", 20, "Unknown"),
  ]);
  assert.deepEqual(tallies.get("trn_1"), { billed: 100, notBilled: 50, reported: true });
  assert.deepEqual(tallies.get("trn_3"), { billed: 0, notBilled: 0, reported: false });
  assert.deepEqual(tallies.get("trn_4"), { billed: 0, notBilled: 0, reported: false });
  assert.deepEqual(sessionCost(tallies.values()), { billed: 100, notBilled: 80, reported: true });
  assert.deepEqual(sessionCost([]), { billed: 0, notBilled: 0, reported: false });
});

test("a tile reads each group's newest bucket and skips groups with no points", () => {
  const latest = latestByGroup({
    metric: "host.cpu.busy",
    unit: "1",
    bucket: "Hour",
    series: [
      {
        group: { hostId: "hst_a" },
        points: [point("2026-11-15T14:00:00+01:00", 2), point("2026-11-15T13:00:00+01:00", 1)],
      },
      { group: { hostId: "hst_b" }, points: [] },
    ],
  });
  assert.deepEqual(
    latest.map((row) => [row.group.hostId, row.point.sum]),
    [["hst_a", 2]],
  );
});

test("a session's window starts on the minute it was created and ends after now", () => {
  assert.deepEqual(sinceWindow(Date.parse("2026-11-15T12:34:56Z"), Date.parse("2026-11-15T13:00:00Z"), 60), {
    from: "2026-11-15T13:34:00+01:00",
    to: "2026-11-15T14:01:00+01:00",
  });
});

test("points land on the full bucket grid and an empty bucket stays a gap", () => {
  const grid = bucketGrid({ from: "2026-11-15T13:30:00+01:00", to: "2026-11-15T16:10:00+01:00" }, "Hour");
  assert.deepEqual(
    grid.map((start) => new Date(start).toISOString()),
    ["2026-11-15T12:00:00.000Z", "2026-11-15T13:00:00.000Z", "2026-11-15T14:00:00.000Z", "2026-11-15T15:00:00.000Z"],
  );
  const placed = placeOnGrid(grid, [point("2026-11-15T14:00:00+01:00", 1), point("2026-11-15T16:00:00+01:00", 2)]);
  assert.deepEqual(
    placed.map((cell) => cell?.sum),
    [undefined, 1, undefined, 2],
  );
});

test("Day buckets start at midnight in the offset of the window", () => {
  const grid = bucketGrid({ from: "2026-11-15T10:00:00-05:00", to: "2026-11-17T10:00:00-05:00" }, "Day");
  assert.deepEqual(
    grid.map((start) => new Date(start).toISOString()),
    ["2026-11-15T05:00:00.000Z", "2026-11-16T05:00:00.000Z", "2026-11-17T05:00:00.000Z"],
  );
});

const outcomePoint = (count: number) => ({ ...point("2026-11-15T13:00:00+01:00", count), count });

test("the failure share counts every outcome except Completed and Withdrawn", () => {
  const share = failureShare({
    metric: "turn.end",
    unit: "{turn}",
    bucket: "Hour",
    series: [
      { group: { outcome: "Completed" }, points: [outcomePoint(80), outcomePoint(10)] },
      { group: { outcome: "Withdrawn" }, points: [outcomePoint(10)] },
      { group: { outcome: "CloneFailed" }, points: [outcomePoint(3)] },
      { group: { outcome: "TimedOut" }, points: [outcomePoint(1)] },
    ],
  });
  assert.deepEqual(share, { failed: 4, total: 104, share: 4 / 104 });
});

test("memory used is one minus available over total, and a bucket missing either side is a gap", () => {
  const mean = (value: number) => ({ ...point("2026-11-15T13:00:00+01:00", value * 2), count: 2 });
  assert.deepEqual(memoryUsedShare([mean(2_000), undefined, mean(1_000)], [mean(8_000), mean(8_000), undefined]), [
    0.75,
    undefined,
    undefined,
  ]);
});

test("the phase window starts one rounded-up minute of max startup before the bucket", () => {
  assert.deepEqual(phaseWindow("2026-11-15T14:00:00+01:00", "Hour", 61), {
    from: "2026-11-15T13:58:00+01:00",
    to: "2026-11-15T15:00:00+01:00",
  });
  assert.deepEqual(phaseWindow("2026-11-15T14:00:00+01:00", "Hour", 0).from, "2026-11-15T14:00:00+01:00");
});

test("a waterfall places each phase from its end minus its duration, per turn", () => {
  const phase = (turnId: string, name: string, at: string, value: number) => ({
    turnId,
    sessionId: "ses_a",
    at,
    value,
    dimensions: { phase: name },
  });
  const turns = waterfalls(
    [
      phase("trn_1", "Boot", "2026-11-15T14:00:03Z", 2),
      phase("trn_1", "Claim", "2026-11-15T14:00:01Z", 1),
      phase("trn_1", "FirstOutput", "2026-11-15T14:00:04Z", 1),
    ],
    [{ ...phase("trn_1", "", "2026-11-15T14:00:04Z", 4), dimensions: {} }],
  );
  assert.deepEqual(turns, [
    {
      turnId: "trn_1",
      startedAt: Date.parse("2026-11-15T14:00:00Z"),
      startupSeconds: 4,
      totalSeconds: 4,
      bars: [
        { phase: "Claim", startSeconds: 0, seconds: 1 },
        { phase: "Boot", startSeconds: 1, seconds: 2 },
        { phase: "FirstOutput", startSeconds: 3, seconds: 1 },
      ],
    },
  ]);
});

test("a color follows its entity in the sorted catalog values, so a filter never repaints", () => {
  const harnesses = ["PiDev", "ClaudeCode", "Codex"];
  assert.equal(entityColor("harness", "ClaudeCode", harnesses), "var(--chart-1)");
  assert.equal(entityColor("harness", "PiDev", harnesses), "var(--chart-3)");
  assert.equal(entityColor("harness", "Other", harnesses), "var(--chart-neutral)");
  assert.equal(entityColor("phase", "FirstOutput", []), "var(--chart-2)");
  assert.equal(entityColor("outcome", "Withdrawn", []), "var(--chart-neutral)");
  assert.equal(entityColor("outcome", "CloneFailed", []), "var(--chart-critical)");
});

test("a metric the catalog lacks has no result instead of the next metric's", () => {
  const present = ["host.cpu.busy", "host.memory.total"];
  const results = ["cpu", "total"];
  assert.equal(resultFor(present, results, "host.memory.available"), undefined);
  assert.equal(resultFor(present, results, "host.memory.total"), "total");
});

const queryFor = (column: PersonaQuery["column"], filter?: string): PersonaQuery => {
  const query = PERSONA_QUERIES.find(
    (candidate) =>
      candidate.column === column &&
      (filter === undefined ? candidate.filter.length === 0 : candidate.filter.includes(filter)),
  );
  if (query === undefined) assert.fail(`no persona query for ${column}`);
  return query;
};

const setOf = (metric: string, series: { group: Record<string, string>; points: MetricPoint[] }[]) => ({
  metric,
  unit: "1",
  bucket: "Day" as const,
  series,
});

test("each persona query asks for its own kind filter and groups by persona id and model", () => {
  assert.deepEqual(
    PERSONA_QUERIES.map(({ metric, filter, groupBy }) => [metric, [...filter], [...groupBy]]),
    [
      ["turn.tokens", ["tokenKind:Input"], ["personaId", "model"]],
      ["turn.tokens", ["tokenKind:Output"], ["personaId", "model"]],
      ["turn.tokens", ["tokenKind:CacheRead"], ["personaId", "model"]],
      ["turn.tokens", ["tokenKind:CacheWrite"], ["personaId", "model"]],
      ["turn.duration", [], ["personaId", "model"]],
      ["change.lines", ["lineKind:Code"], ["personaId", "model"]],
      ["change.lines", ["lineKind:Text"], ["personaId", "model"]],
      ["change.merged", [], ["personaId", "model"]],
    ],
  );
});

test("a persona row adds its points across buckets and across the queries of one column", () => {
  const rows = personaRows([
    {
      query: queryFor("cacheTokens", "tokenKind:CacheRead"),
      set: setOf("turn.tokens", [
        {
          group: { personaId: "prs_a" },
          points: [point("2026-11-14T00:00:00+00:00", 30), point("2026-11-15T00:00:00+00:00", 20)],
        },
      ]),
    },
    {
      query: queryFor("cacheTokens", "tokenKind:CacheWrite"),
      set: setOf("turn.tokens", [{ group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 5)] }]),
    },
    {
      query: queryFor("hours"),
      set: setOf("turn.duration", [
        { group: { personaId: "prs_a", personaName: "Builder" }, points: [point("2026-11-15T00:00:00+00:00", 5400)] },
      ]),
    },
    {
      query: queryFor("codeLines", "lineKind:Code"),
      set: setOf("change.lines", [{ group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 12)] }]),
    },
    {
      query: queryFor("textLines", "lineKind:Text"),
      set: setOf("change.lines", [{ group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 7)] }]),
    },
    {
      query: queryFor("merged"),
      set: setOf("change.merged", [
        {
          group: { personaId: "prs_a", personaName: "Builder" },
          points: [{ ...point("2026-11-15T00:00:00+00:00", 3), count: 3 }],
        },
      ]),
    },
  ]);
  assert.deepEqual(rows, [
    {
      personaId: "prs_a",
      name: "Builder",
      aggregate: false,
      merged: 3,
      codeLines: 12,
      textLines: 7,
      inputTokens: undefined,
      outputTokens: undefined,
      cacheTokens: 55,
      hours: 1.5,
    },
  ]);
});

test("a persona folded out of a query shows that column unavailable, and cache needs both reads and writes", () => {
  const rows = personaRows([
    {
      query: queryFor("hours"),
      set: setOf("turn.duration", [
        { group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 3600)] },
      ]),
    },
    {
      query: queryFor("cacheTokens", "tokenKind:CacheRead"),
      set: setOf("turn.tokens", [{ group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 30)] }]),
    },
    {
      query: queryFor("cacheTokens", "tokenKind:CacheWrite"),
      set: setOf("turn.tokens", []),
    },
    {
      query: queryFor("merged"),
      set: setOf("change.merged", [
        { group: { personaId: "prs_a" }, points: [{ ...point("2026-11-15T00:00:00+00:00", 2), count: 2 }] },
      ]),
    },
  ]);
  assert.deepEqual(rows, [
    {
      personaId: "prs_a",
      name: "prs_a",
      aggregate: false,
      merged: 2,
      codeLines: undefined,
      textLines: undefined,
      inputTokens: undefined,
      outputTokens: undefined,
      cacheTokens: undefined,
      hours: 1,
    },
  ]);
});

test("the group the API folds the rest into keeps its row, but its values stay unavailable", () => {
  const rows = personaRows([
    {
      query: queryFor("inputTokens", "tokenKind:Input"),
      set: setOf("turn.tokens", [
        { group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 10)] },
        { group: { personaId: "Other" }, points: [point("2026-11-15T00:00:00+00:00", 70)] },
      ]),
    },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.personaId, row.name, row.aggregate, row.inputTokens]),
    [
      ["prs_a", "prs_a", false, 10],
      ["Other", "Other personas", true, undefined],
    ],
  );
});

test("points without a persona id join no row", () => {
  const rows = personaRows([
    {
      query: queryFor("outputTokens", "tokenKind:Output"),
      set: setOf("turn.tokens", [
        { group: {}, points: [point("2026-11-15T00:00:00+00:00", 40)] },
        { group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 4)] },
      ]),
    },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.personaId, row.outputTokens]),
    [["prs_a", 4]],
  );
});

test("persona rows sort by a column, highest first with unavailable last, and by name, A to Z", () => {
  const row = (name: string, hours: number | undefined) => ({
    personaId: name,
    name,
    aggregate: false,
    merged: 0,
    codeLines: 0,
    textLines: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheTokens: 0,
    hours,
  });
  const rows = [row("Writer", 3), row("Builder", undefined), row("Reviewer", 2)];
  assert.deepEqual(
    sortValueRows(rows, "hours").map((item) => item.name),
    ["Writer", "Reviewer", "Builder"],
  );
  assert.deepEqual(
    sortValueRows(rows, "name").map((item) => item.name),
    ["Builder", "Reviewer", "Writer"],
  );
});

test("a persona expands into one row per model, summed over that model's series", () => {
  const rows = personaModelRows([
    {
      query: queryFor("hours"),
      set: setOf("turn.duration", [
        { group: { personaId: "prs_a", model: "model-x" }, points: [point("2026-11-15T00:00:00+00:00", 3600)] },
        { group: { personaId: "prs_a", model: "model-y" }, points: [point("2026-11-15T00:00:00+00:00", 600)] },
        { group: { personaId: "prs_b", model: "model-x" }, points: [point("2026-11-15T00:00:00+00:00", 7200)] },
        { group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 99)] },
      ]),
    },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.personaId, row.model, row.name, row.hours]),
    [
      ["prs_a", "model-x", "model-x", 1],
      ["prs_a", "model-y", "model-y", 600 / 3600],
      ["prs_b", "model-x", "model-x", 2],
    ],
  );
});

test("the model-only view sums each model across personas, and the folded group stays unavailable", () => {
  const rows = modelRows([
    {
      query: queryFor("hours"),
      set: setOf("turn.duration", [
        { group: { personaId: "prs_a", model: "model-x" }, points: [point("2026-11-15T00:00:00+00:00", 3600)] },
        { group: { personaId: "prs_b", model: "model-x" }, points: [point("2026-11-15T00:00:00+00:00", 7200)] },
        { group: { personaId: "prs_c", model: "Other" }, points: [point("2026-11-15T00:00:00+00:00", 1800)] },
        { group: { personaId: "prs_a" }, points: [point("2026-11-15T00:00:00+00:00", 99)] },
      ]),
    },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.model, row.name, row.aggregate, row.hours]),
    [
      ["model-x", "model-x", false, 3],
      ["Other", "Other models", true, undefined],
    ],
  );
});
