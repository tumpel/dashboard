import assert from "node:assert/strict";
import { test } from "node:test";
import type { TurnSummary } from "../src/api/port.ts";
import { answeredAt, isQuestion } from "../src/crew-work.ts";
import { readTurnsSince } from "../src/session-view.ts";

test("a pause is a question only when the session itself asked it", () => {
  const asked = { subscriptionId: "sub_a", reason: { kind: "ByRequest", message: "Which one stays?" } } as const;
  const event = { subscriptionId: "sub_a", question: "Which one stays?" };
  assert.equal(isQuestion(asked, [event]), true);
  assert.equal(isQuestion(asked, []), false);
  assert.equal(isQuestion(asked, [{ ...event, subscriptionId: "sub_b" }]), false);
  assert.equal(isQuestion({ ...asked, reason: { kind: "ByRequest", message: "Back on Monday" } }, [event]), false);
  assert.equal(isQuestion({ ...asked, reason: { kind: "CrewFailing" } }, [event]), false);
});

test("a reply counts from a person's turn or a steer after the pause, also once a later turn runs", () => {
  const paused = { pausedAt: new Date(1000).toISOString() };
  const person = { sender: { kind: "Person", principalId: "prn_a" } } as const;
  const crew = { sender: { kind: "Subscription", subscriptionId: "sub_a" } } as const;
  assert.equal(answeredAt(paused, [{ ...person, createdAt: 500 }], []), undefined);
  assert.equal(answeredAt(paused, [{ ...crew, createdAt: 2000 }], []), undefined);
  assert.equal(answeredAt(paused, [{ ...person, createdAt: 2000 }], []), 2000);
  assert.equal(
    answeredAt(
      paused,
      [
        { ...crew, createdAt: 3000 },
        { ...person, createdAt: 2000 },
      ],
      [],
    ),
    2000,
  );
  assert.equal(answeredAt(paused, [], [{ state: "Pending", createdAt: 3000 }]), 3000);
  assert.equal(answeredAt(paused, [], [{ state: "TurnEnded", createdAt: 3000 }]), undefined);
});

test("the turns since a pause include the one that ran through it and read no page before it", async () => {
  const turn = (turnId: string, createdAt: number, updatedAt: number) =>
    ({ turnId, createdAt, updatedAt }) as TurnSummary;
  const pages = [
    { items: [turn("trn_5", 5000, 5500), turn("trn_4", 4000, 4500)], nextCursor: "4" },
    { items: [turn("trn_3", 500, 1500), turn("trn_2", 200, 400)], nextCursor: "2" },
  ];
  const asked: (string | undefined)[] = [];
  const turns = await readTurnsSince(
    {
      listOlderTurns: async (_sessionId, after) => {
        asked.push(after);
        return pages.shift() ?? assert.fail("read a page before the pause");
      },
    },
    "ses_a",
    1000,
  );
  assert.deepEqual(
    turns.map(({ turnId }) => turnId),
    ["trn_5", "trn_4", "trn_3"],
  );
  assert.deepEqual(asked, [undefined, "4"]);
});
