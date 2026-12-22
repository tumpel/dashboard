import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import type { Turn, TurnPage } from "../src/api/port.ts";
import { addSentTurn, newestTurnsOptions, refreshTurnsMissing } from "../src/transcript-queries.ts";

const turn = (turnId: string): Turn => ({
  turnId,
  tenantId: "tenant-a",
  sessionId: "ses_1",
  boxId: "box_1",
  prompt: turnId,
  state: "Offered",
  lineCount: 0,
  createdAt: 1,
  updatedAt: 1,
});

const openTurns = async (t: TestContext, listNewestTurns: () => Promise<TurnPage>) => {
  const client = new QueryClient();
  const observer = new InfiniteQueryObserver(client, newestTurnsOptions({ listNewestTurns }, "tenant-a", "ses_1"));
  const close = observer.subscribe(() => undefined);
  t.after(() => {
    close();
    client.clear();
  });
  const settled = async (): Promise<string[]> => {
    while (observer.getCurrentResult().isFetching) await new Promise((resolve) => setImmediate(resolve));
    return (observer.getCurrentResult().data ?? []).map(({ turnId }) => turnId);
  };
  await settled();
  return { client, settled };
};

test("a session read lists the turns again only when it names one the page lacks", async (t) => {
  let stored = [turn("running")];
  let reads = 0;
  const { client, settled } = await openTurns(t, async () => {
    reads += 1;
    return { items: stored, nextCursor: null };
  });

  refreshTurnsMissing(client, "tenant-a", { sessionId: "ses_1", lastTurnId: "running" });
  assert.deepEqual(await settled(), ["running"]);
  assert.equal(reads, 1);

  stored = [turn("waiting"), turn("running")];
  refreshTurnsMissing(client, "tenant-a", { sessionId: "ses_1", lastTurnId: "waiting" });
  assert.deepEqual(await settled(), ["running", "waiting"]);
  assert.equal(reads, 2);
});

test("a sent turn does not hide one that someone else sent before it", async (t) => {
  let stored = [turn("running")];
  const { client, settled } = await openTurns(t, async () => ({ items: stored, nextCursor: null }));

  stored = [turn("mine"), turn("theirs"), turn("running")];
  addSentTurn(client, "tenant-a", turn("mine"));
  refreshTurnsMissing(client, "tenant-a", { sessionId: "ses_1", lastTurnId: "mine" });

  assert.deepEqual(await settled(), ["running", "theirs", "mine"]);
});

test("a session read lets a slow list read finish", async (t) => {
  const answers: ((page: TurnPage) => void)[] = [];
  const opening = openTurns(t, () => new Promise((resolve) => answers.push(resolve)));
  answers.shift()?.({ items: [turn("running")], nextCursor: null });
  const { client, settled } = await opening;

  refreshTurnsMissing(client, "tenant-a", { sessionId: "ses_1", lastTurnId: "waiting" });
  refreshTurnsMissing(client, "tenant-a", { sessionId: "ses_1", lastTurnId: "waiting" });
  assert.equal(answers.length, 1);
  answers.shift()?.({ items: [turn("waiting"), turn("running")], nextCursor: null });

  assert.deepEqual(await settled(), ["running", "waiting"]);
});
