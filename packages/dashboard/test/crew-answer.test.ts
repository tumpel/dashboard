import assert from "node:assert/strict";
import { test } from "node:test";
import { answeredAt, isQuestion, type PausedWork } from "../src/crew-work.ts";

const paused = (reason: PausedWork["reason"]): PausedWork => ({
  subscriptionId: "sub_a",
  tenantId: "tnt_a",
  sessionId: "ses_a",
  events: ["TurnCompleted"],
  crewTags: [],
  expiresAt: "2026-12-31T00:00:00Z",
  cursorEventId: 0,
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  createdAt: 0,
  updatedAt: 0,
  state: "Paused",
  reason,
  pausedAt: new Date(1000).toISOString(),
});
const asked = paused({ kind: "ByRequest", message: "Which one stays?" });
const event = {
  event: "QuestionAsked" as const,
  eventId: 1,
  tenantId: "tnt_a",
  createdAt: 1000,
  subscriptionId: "sub_a",
  sessionId: "ses_a",
  question: "Which one stays?",
};

test("a pause is a question only when the session itself asked it", () => {
  assert.equal(isQuestion(asked, [event]), true);
  assert.equal(isQuestion(asked, []), false);
  assert.equal(isQuestion(asked, [{ ...event, subscriptionId: "sub_b" }]), false);
  assert.equal(isQuestion(paused({ kind: "ByRequest", message: "Back on Monday" }), [event]), false);
  assert.equal(isQuestion(paused({ kind: "CrewFailing" }), [event]), false);
});

test("a reply counts from a person's turn or a steer after the pause", () => {
  const turn = (createdAt: number, kind: "Person" | "Subscription") => ({
    lastTurn: {
      turnId: "trn_a",
      tenantId: "tnt_a",
      sessionId: "ses_a",
      boxId: "box_a",
      lineCount: 0,
      createdAt,
      updatedAt: createdAt,
      state: "Running" as const,
      sender: kind === "Person" ? { kind, principalId: "prn_a" } : { kind, subscriptionId: "sub_a" },
    },
  });
  const steer = { steerId: "str_a", turnId: "trn_a", prompt: "Yes", createdAt: 3000 };
  assert.equal(answeredAt(asked, turn(500, "Person"), []), undefined);
  assert.equal(answeredAt(asked, turn(2000, "Subscription"), []), undefined);
  assert.equal(answeredAt(asked, turn(2000, "Person"), []), 2000);
  assert.equal(answeredAt(asked, turn(500, "Subscription"), [{ ...steer, state: "Pending" }]), 3000);
  assert.equal(answeredAt(asked, turn(500, "Subscription"), [{ ...steer, state: "TurnEnded" }]), undefined);
});
