import assert from "node:assert/strict";
import { test } from "node:test";
import { TurnFailureReasonSchema } from "@tumpel/schemas";
import { type FailedTurn, failureAdvice } from "../src/turn-failure.ts";

test("no advice sends a person to delete files, or promises that files are saved or lost", () => {
  for (const reason of TurnFailureReasonSchema.options) {
    assert.doesNotMatch(failureAdvice({ reason } as FailedTurn), /archive|delete|files are/i, reason);
  }
  assert.equal(
    failureAdvice({ reason: "SnapshotUnreadable" } as FailedTurn),
    "Try the same prompt again. If it fails again, start a new session.",
  );
});
