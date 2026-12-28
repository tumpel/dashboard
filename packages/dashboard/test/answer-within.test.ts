import assert from "node:assert/strict";
import { test } from "node:test";
import { answerWithin } from "../src/api/answer-within.ts";

test("an answer whose body stops halfway is cut off at the limit", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const reading = Promise.withResolvers<void>();
  const answer = answerWithin(1_000, async (signal) => {
    const body = new ReadableStream({
      start: (controller) => signal.addEventListener("abort", () => controller.error(signal.reason)),
      pull: () => reading.resolve(),
    });
    return new Response(body);
  });
  await reading.promise;
  t.mock.timers.tick(1_000);
  await assert.rejects(answer, { name: "TimeoutError" });
});
