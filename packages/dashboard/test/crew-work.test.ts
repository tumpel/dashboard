import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import type { WorkTask } from "../src/api/port.ts";
import {
  CrewsSearchSchema,
  crewKeys,
  failedSessionsOf,
  foremanLabel,
  orderOpenWork,
  orderTasks,
  progressParts,
  progressText,
  staleWorkOf,
  visibleTasks,
  workStandsOpen,
  workTitle,
} from "../src/crew-work.ts";

test("orderOpenWork puts paused work first and drops duplicates from active", () => {
  const ordered = orderOpenWork(
    [{ subscriptionId: "sub_p1" }, { subscriptionId: "sub_p2" }],
    [{ subscriptionId: "sub_p2" }, { subscriptionId: "sub_a1" }],
  );
  assert.deepEqual(
    ordered.map(({ subscriptionId }) => subscriptionId),
    ["sub_p1", "sub_p2", "sub_a1"],
  );
});

test("workStandsOpen opens paused work, work with failed sessions, and landed work", () => {
  assert.equal(workStandsOpen({ state: "Paused" }, false, 0), true);
  assert.equal(workStandsOpen({ state: "Active" }, false, 1), true);
  assert.equal(workStandsOpen({ state: "Active" }, true, 0), true);
  assert.equal(workStandsOpen({ state: "Ended" }, true, 0), true);
  assert.equal(workStandsOpen({ state: "Active" }, false, 0), false);
  assert.equal(workStandsOpen({ state: "Ended" }, false, 0), false);
});

test("failedSessionsOf matches open work by every crew tag and skips ended or untagged work", () => {
  const sessions = [
    { sessionId: "ses_1", tags: ["crew:a", "step:1"] },
    { sessionId: "ses_2", tags: ["crew:a"] },
    { sessionId: "ses_3", tags: ["crew:b"] },
  ];
  assert.deepEqual(
    failedSessionsOf({ state: "Active", crewTags: ["crew:a", "step:1"] }, sessions).map(({ sessionId }) => sessionId),
    ["ses_1"],
  );
  assert.deepEqual(failedSessionsOf({ state: "Active", crewTags: [] }, sessions), []);
  assert.deepEqual(failedSessionsOf({ state: "Ended", crewTags: ["crew:a"] }, sessions), []);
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

test("progressParts, progressText and workTitle format report progress and fallbacks", () => {
  assert.deepEqual(progressParts({ total: 0, done: 0, blocked: 1 }), { done: "No tasks yet" });
  assert.equal(progressText({ total: 0, done: 0, blocked: 0 }), "No tasks yet");
  assert.equal(progressText({ total: 5, done: 2, blocked: 0 }), "2 of 5 done");
  assert.equal(progressText({ total: 5, done: 2, blocked: 1 }), "2 of 5 done, 1 blocked");
  assert.equal(
    workTitle(
      {
        createdAt: 1_000,
        goal: "Fallback goal",
        progress: { title: "Reported title", total: 2, done: 1, blocked: 0, reportedAt: "2026-12-30T10:00:00Z" },
      },
      10_000,
    ),
    "Reported title",
  );
});

test("CrewsSearchSchema opens Open for old Active and Paused links while keeping Ended", () => {
  assert.deepEqual(CrewsSearchSchema.parse({ search: [], work: ["Active"] }), { search: [], work: [] });
  assert.deepEqual(CrewsSearchSchema.parse({ search: [], work: ["Paused"] }), { search: [], work: [] });
  assert.deepEqual(CrewsSearchSchema.parse({ search: [], work: ["Ended"] }), { search: [], work: ["Ended"] });
  assert.deepEqual(CrewsSearchSchema.parse({ search: ["shop"], work: ["Open"] }), {
    search: ["shop"],
    work: ["Open"],
  });
});

test("staleWorkOf selects pending work reads and reads whose foreman matches, skipping other crews", () => {
  const client = new QueryClient();
  const pendingList = crewKeys.workOf("tnt_a", "crw_pending", "Active");
  const matchingList = crewKeys.workOf("tnt_a", "crw_a", "Active");
  const otherList = crewKeys.workOf("tnt_a", "crw_b", "Active");
  const pendingItem = crewKeys.workItem("tnt_a", "sub_pending");
  const matchingItem = crewKeys.workItem("tnt_a", "sub_a");
  const otherItem = crewKeys.workItem("tnt_a", "sub_b");

  client.getQueryCache().build(client, { queryKey: pendingList });
  client.setQueryData(matchingList, {
    pages: [{ items: [{ sessionId: "ses_foreman" }], nextCursor: null }],
    pageParams: [undefined],
  });
  client.setQueryData(otherList, {
    pages: [{ items: [{ sessionId: "ses_other" }], nextCursor: null }],
    pageParams: [undefined],
  });
  client.getQueryCache().build(client, { queryKey: pendingItem });
  client.setQueryData(matchingItem, { sessionId: "ses_foreman" });
  client.setQueryData(otherItem, { sessionId: "ses_other" });

  const staleKeys = staleWorkOf(client, "tnt_a", "ses_foreman").map(({ queryKey }) => queryKey);
  assert.deepEqual(staleKeys, [pendingList, matchingList, pendingItem, matchingItem]);
});
