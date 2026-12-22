import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { SessionSummary, SessionView, Turn, TurnPage } from "../src/api/port.ts";
import { addSentTurn, sessionViewOptions } from "../src/session-view.ts";

const turn = (turnId: string, state: "Offered" | "Completed" = "Completed"): Turn => ({
  turnId,
  tenantId: "tenant-a",
  sessionId: "ses_1",
  boxId: "box_1",
  prompt: turnId,
  state,
  lineCount: 0,
  createdAt: 1,
  updatedAt: 1,
});

const session: SessionSummary = {
  sessionId: "ses_1",
  tenantId: "tenant-a",
  principalId: "prn_1",
  hostId: "hst_1",
  boxId: "box_1",
  personaId: "per_1",
  repository: "https://github.com/owner/repo-name",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_1" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  state: "Idle",
  lastTurnId: "t1",
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-01T12:00:00Z",
  lastTurn: turn("t1"),
  boxRetention: "Auto",
  createdAt: 1,
  updatedAt: 1,
};

const openView = async (t: TestContext, turnsNow: () => TurnPage) => {
  const none = { items: [], nextCursor: null };
  const lists = { snapshots: none, credentialHandovers: none, stopFailures: none, triggers: none };
  const getSessionView = async (): Promise<SessionView> => ({ session, turns: turnsNow(), ...lists });
  const client = new QueryClient();
  const observer = new QueryObserver(client, sessionViewOptions({ getSessionView }, "tenant-a", "ses_1"));
  const close = observer.subscribe(() => undefined);
  t.after(() => {
    close();
    client.clear();
  });
  const settled = async () => {
    while (observer.getCurrentResult().isFetching) await new Promise((resolve) => setImmediate(resolve));
    const turns = observer.getCurrentResult().data?.turns;
    return { ids: turns?.items.map(({ turnId }) => turnId), nextCursor: turns?.nextCursor };
  };
  await settled();
  return { client, settled, refresh: () => observer.refetch().then(settled) };
};

test("a sent turn does not hide one that someone else sent before it", async (t) => {
  let turns = { items: [turn("running")], nextCursor: null };
  const { client, settled } = await openView(t, () => turns);

  turns = { items: [turn("mine", "Offered"), turn("theirs", "Offered"), turn("running")], nextCursor: null };
  addSentTurn(client, "tenant-a", turn("mine", "Offered"));

  assert.deepEqual((await settled()).ids, ["mine", "theirs", "running"]);
});

test("a refresh keeps the turns that newer ones pushed off its first page", async (t) => {
  let turns = { items: [turn("t3"), turn("t2"), turn("t1")], nextCursor: "before t1" };
  const { refresh } = await openView(t, () => turns);

  turns = { items: [turn("t4"), turn("t3"), turn("t2")], nextCursor: "before t2" };
  assert.deepEqual(await refresh(), { ids: ["t4", "t3", "t2", "t1"], nextCursor: "before t1" });

  turns = { items: [turn("t9"), turn("t8"), turn("t7")], nextCursor: "before t7" };
  assert.deepEqual(await refresh(), { ids: ["t9", "t8", "t7"], nextCursor: "before t7" });
});

test("a refresh drops an unfinished turn it no longer lists, because its state would never change again", async (t) => {
  let turns = { items: [turn("t2", "Offered"), turn("t1", "Offered")], nextCursor: "before t1" };
  const { refresh } = await openView(t, () => turns);

  turns = { items: [turn("t3", "Offered"), turn("t2", "Offered")], nextCursor: "before t2" };
  assert.deepEqual(await refresh(), { ids: ["t3", "t2"], nextCursor: "before t2" });
});
