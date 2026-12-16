import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_TRANSCRIPT, mergePage } from "../src/transcript.ts";

test("a page appends only the lines beyond the view cursor and advances to the page cursor", () => {
  const view = { ...EMPTY_TRANSCRIPT, lines: [{ lineSeq: 2, text: "second" }], cursor: 2 };
  const result = mergePage(view, {
    form: "Compact",
    sessionId: "ses_1",
    sessionState: "Running",
    turns: [
      {
        turnId: "trn_1",
        lines: [
          { lineSeq: 2, text: "second" },
          { lineSeq: 3, text: "third" },
        ],
      },
    ],
    cursor: 3,
    finished: false,
  });

  assert.deepEqual(result, {
    ...view,
    lines: [...view.lines, { lineSeq: 3, text: "third" }],
    cursor: 3,
  });
});

test("an older page leaves the view cursor in place", () => {
  const view = { ...EMPTY_TRANSCRIPT, lines: [{ lineSeq: 2, text: "second" }], cursor: 2 };
  const result = mergePage(view, {
    form: "Raw",
    sessionState: "Running",
    lines: [{ sessionId: "ses_1", tenantId: "tenant-a", turnId: "trn_1", lineSeq: 1, text: "first", createdAt: 1 }],
    cursor: 1,
    finished: false,
  });

  assert.deepEqual(result, view);
});
