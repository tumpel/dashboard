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

test("the limit ends once the body is in", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const signals: AbortSignal[] = [];
  const answer = await answerWithin(1_000, async (signal) => {
    signals.push(signal);
    return Response.json({ ready: true }, { status: 201 });
  });
  t.mock.timers.tick(1_000);
  assert.deepEqual(
    signals.map(({ aborted }) => aborted),
    [false],
  );
  assert.equal(answer.status, 201);
  assert.deepEqual(await answer.json(), { ready: true });
});
