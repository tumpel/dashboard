import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionSummary, SubscriptionSummary, WorkTask } from "../src/api/port.ts";
import {
  CrewsSearchSchema,
  foremanLabel,
  orderOpenWork,
  orderTasks,
  partitionWorkSessions,
  progressText,
  visibleTasks,
  workStandsOpen,
  workTitle,
} from "../src/crew-work.ts";

const baseWork = {
  tenantId: "tnt_a",
  sessionId: "ses_foreman",
  events: ["TurnCompleted" as const],
  crewTags: ["crew:a"],
  expiresAt: "2099-01-01T00:00:00Z",
  cursorEventId: 0,
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  createdAt: 1_000,
  updatedAt: 1_000,
};

const activeWork = (
  subscriptionId: string,
  extra: Partial<Extract<SubscriptionSummary, { state: "Active" }>> = {},
): SubscriptionSummary => ({
  ...baseWork,
  subscriptionId,
  state: "Active",
  ...extra,
});

const pausedWork = (subscriptionId: string): SubscriptionSummary => ({
  ...baseWork,
  subscriptionId,
  state: "Paused",
  reason: { kind: "ByRequest", message: "Wait" },
  pausedAt: "2026-12-30T10:00:00Z",
});

const endedWork = (subscriptionId: string): SubscriptionSummary => ({
  ...baseWork,
  subscriptionId,
  state: "Ended",
  reason: "GoalMet",
  endedAt: "2026-12-30T10:00:00Z",
});

const sessionOf = (
  sessionId: string,
  state: "Running" | "Idle" | "Failed",
  lastTurn: SessionSummary["lastTurn"],
): SessionSummary => {
  const shared = {
    sessionId,
    tenantId: "tnt_a",
    name: sessionId,
    principalId: "prn_a",
    hostId: "hst_a",
    boxId: "box_a",
    personaId: "prs_a",
    repository: "https://github.com/owner/repo",
    origin: { kind: "Prompt" as const },
    startedBy: { kind: "Person" as const, principalId: "prn_a" },
    tags: ["crew:a"],
    harness: "ClaudeCode" as const,
    harnessVersion: "1.0.0",
    boxRetention: "Auto" as const,
    boxMemoryMib: 4096,
    lastTurnId: lastTurn.turnId,
    lastTurnState: lastTurn.state,
    lastTurnAt: "2026-12-30T10:00:00Z",
    lastTurn,
    createdAt: 1_000,
    updatedAt: 1_000,
  };
  if (state === "Failed") return { ...shared, state };
  if (state === "Running") return { ...shared, state };
  return { ...shared, state };
};

const completedTurn = (sessionId: string): SessionSummary["lastTurn"] => ({
  turnId: `trn_${sessionId}`,
  tenantId: "tnt_a",
  sessionId,
  boxId: "box_a",
  lineCount: 1,
  createdAt: 1_000,
  updatedAt: 1_000,
  state: "Completed",
});

const failedTurn = (
  sessionId: string,
  reason: Extract<SessionSummary["lastTurn"], { state: "Failed" }>["reason"],
): SessionSummary["lastTurn"] => ({
  turnId: `trn_${sessionId}`,
  tenantId: "tnt_a",
  sessionId,
  boxId: "box_a",
  lineCount: 1,
  createdAt: 1_000,
  updatedAt: 1_000,
  state: "Failed",
  reason,
  detail: "detail",
  failedAt: "2026-12-30T10:00:00Z",
});

test("orderOpenWork puts paused work first and drops duplicates from active", () => {
  const ordered = orderOpenWork(
    [pausedWork("sub_p1"), pausedWork("sub_p2")],
    [activeWork("sub_p2"), activeWork("sub_a1")],
  );
  assert.deepEqual(
    ordered.map(({ subscriptionId }) => subscriptionId),
    ["sub_p1", "sub_p2", "sub_a1"],
  );
});

test("workStandsOpen opens paused work, work with failed sessions, and landed work", () => {
  assert.equal(workStandsOpen(pausedWork("sub_p"), false, 0), true);
  assert.equal(workStandsOpen(activeWork("sub_a"), false, 1), true);
  assert.equal(workStandsOpen(activeWork("sub_a"), true, 0), true);
  assert.equal(workStandsOpen(endedWork("sub_e"), true, 0), true);
  assert.equal(workStandsOpen(activeWork("sub_a"), false, 0), false);
  assert.equal(workStandsOpen(endedWork("sub_e"), false, 0), false);
});

test("partitionWorkSessions separates failed open sessions and leaves out the foreman from open sessions", () => {
  const foreman = sessionOf("ses_foreman", "Idle", completedTurn("ses_foreman"));
  const running = sessionOf("ses_running", "Running", completedTurn("ses_running"));
  const cancelled = sessionOf("ses_cancelled", "Idle", failedTurn("ses_cancelled", "Cancelled"));
  const timedOut = sessionOf("ses_timed_out", "Idle", failedTurn("ses_timed_out", "TurnTimedOut"));
  const failedState = sessionOf("ses_failed", "Failed", completedTurn("ses_failed"));

  const { failed, open } = partitionWorkSessions([foreman, running, cancelled, timedOut, failedState], "ses_foreman");
  assert.deepEqual(
    failed.map(({ sessionId }) => sessionId),
    ["ses_timed_out", "ses_failed"],
  );
  assert.deepEqual(
    open.map(({ sessionId }) => sessionId),
    ["ses_running", "ses_cancelled"],
  );
});

test("orderTasks puts Blocked, Open, Unrecognised, then Done while keeping order inside each state", () => {
  const tasks: WorkTask[] = [
    { title: "done-1", state: "Done" },
    { title: "open-1", state: "Open" },
    { title: "unknown-1", state: "Unrecognised" },
    { title: "blocked-1", state: "Blocked" },
    { title: "done-2", state: "Done" },
    { title: "open-2", state: "Open" },
    { title: "blocked-2", state: "Blocked" },
  ];
  assert.deepEqual(
    orderTasks(tasks).map(({ title }) => title),
    ["blocked-1", "blocked-2", "open-1", "open-2", "unknown-1", "done-1", "done-2"],
  );
});

test("visibleTasks folds extra done tasks on open work and all tasks on large ended work", () => {
  const five = Array.from({ length: 5 }, (_, index): WorkTask => ({ title: `t${index}`, state: "Done" }));
  assert.equal(visibleTasks(five, false).hidden, 0);
  assert.equal(visibleTasks(five, true).hidden, 0);

  const seven: WorkTask[] = [
    { title: "b1", state: "Blocked" },
    { title: "o1", state: "Open" },
    { title: "o2", state: "Open" },
    { title: "u1", state: "Unrecognised" },
    { title: "d1", state: "Done" },
    { title: "d2", state: "Done" },
    { title: "d3", state: "Done" },
  ];
  assert.deepEqual(visibleTasks(seven, false), { shown: seven.slice(0, 6), hidden: 1 });

  const sixDone = Array.from({ length: 6 }, (_, index): WorkTask => ({ title: `d${index}`, state: "Done" }));
  assert.deepEqual(visibleTasks(sixDone, true), { shown: [], hidden: 6 });
});

test("foremanLabel collapses to Open foreman when the title repeats the work title", () => {
  assert.equal(foremanLabel("Release version 4")("Release version 4"), "Open foreman");
  assert.equal(foremanLabel("Orders paid twice")("Fix orders paid twice"), "Open foreman");
  assert.equal(foremanLabel("Release version 4 of the shop")("Release version 4"), "Open foreman");
  assert.equal(foremanLabel("Release version 4")("Brave Lantern"), "Foreman: Brave Lantern");
  assert.equal(foremanLabel(undefined)("Release version 4"), "Foreman: Release version 4");
});

test("progressText and workTitle format report progress and fallbacks", () => {
  assert.equal(
    progressText({ title: "T", total: 0, done: 0, blocked: 0, reportedAt: "2026-12-30T10:00:00Z" }),
    "No tasks yet",
  );
  assert.equal(
    progressText({ title: "T", total: 5, done: 2, blocked: 0, reportedAt: "2026-12-30T10:00:00Z" }),
    "2 of 5 done",
  );
  assert.equal(
    progressText({ title: "T", total: 5, done: 2, blocked: 1, reportedAt: "2026-12-30T10:00:00Z" }),
    "2 of 5 done, 1 blocked",
  );
  assert.equal(
    workTitle(
      activeWork("sub_a", {
        goal: "Fallback goal",
        progress: { title: "Reported title", total: 2, done: 1, blocked: 0, reportedAt: "2026-12-30T10:00:00Z" },
      }),
      10_000,
    ),
    "Reported title",
  );
});

test("CrewsSearchSchema opens Open for old Active and Paused links while keeping Ended", () => {
  assert.deepEqual(CrewsSearchSchema.parse({ search: [], work: ["Active"] }), { search: [], work: [] });
  assert.deepEqual(CrewsSearchSchema.parse({ search: [], work: ["Paused"] }), { search: [], work: [] });
  assert.deepEqual(CrewsSearchSchema.parse({ search: [], work: ["Ended"] }), { search: [], work: ["Ended"] });
  assert.deepEqual(CrewsSearchSchema.parse({ search: ["shop"], work: ["Open"] }), { search: ["shop"], work: ["Open"] });
});
