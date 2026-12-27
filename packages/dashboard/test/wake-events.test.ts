import assert from "node:assert/strict";
import { test } from "node:test";
import { chosenOf, type WakeEvent, withChoice } from "../src/wake-events.ts";

test("with every choice switched off the saved list still holds both failures, because the API refuses an empty list", () => {
  const listed: WakeEvent[] = ["SubscriptionEnded", "QuestionAsked"];
  const saved = chosenOf(listed).reduce<WakeEvent[]>((events, event) => withChoice(events, event, false), listed);
  assert.deepEqual(saved, ["TurnFailed", "SessionFailed"]);
});
