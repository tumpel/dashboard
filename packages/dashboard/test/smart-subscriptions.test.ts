import assert from "node:assert/strict";
import { test } from "node:test";
import { latestVerdict, type SessionEvent, type SmartCondition } from "../src/smart-subscriptions.ts";

test("the latest verdict is the newest one on the same condition, past a later turn judged on other conditions", () => {
  const met: SmartCondition = { judge: "Arbiter", arbiterId: "arb_1", condition: "The goal is met." };
  const blocked: SmartCondition = { judge: "Regex", pattern: "(?i)blocked" };
  const judged = { event: "TurnJudged", tenantId: "tnt_1", sessionId: "ses_1", foremanSessionId: "ses_2" } as const;
  const events: SessionEvent[] = [
    {
      ...judged,
      eventId: 1,
      createdAt: 10,
      turnId: "trn_1",
      atRest: false,
      verdicts: [{ verdict: "No", condition: met }],
    },
    {
      ...judged,
      eventId: 2,
      createdAt: 20,
      turnId: "trn_2",
      atRest: false,
      verdicts: [{ verdict: "Yes", condition: met }],
    },
    {
      ...judged,
      eventId: 3,
      createdAt: 30,
      turnId: "trn_3",
      atRest: true,
      verdicts: [{ verdict: "No", condition: blocked }],
    },
  ];
  assert.deepEqual(latestVerdict(events, met), {
    verdict: { verdict: "Yes", condition: met },
    turnId: "trn_2",
    at: 20,
  });
});
