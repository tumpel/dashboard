import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_TRANSCRIPT, mergeFrame, mergePage } from "../src/transcript.ts";

test("a contiguous frame appends its lines and advances to the page cursor", () => {
  const view = { ...EMPTY_TRANSCRIPT, lines: [{ lineSeq: 2, text: "second" }], cursor: 2 };
  const result = mergeFrame(view, {
    after: 2,
    page: {
      form: "Compact",
      sessionId: "ses_1",
      sessionState: "Running",
      turns: [{ turnId: "trn_1", lines: [{ lineSeq: 3, text: "third" }] }],
      cursor: 4,
      finished: false,
    },
  });

  assert.deepEqual(result, {
    view: { ...view, lines: [...view.lines, { lineSeq: 3, text: "third" }], cursor: 4 },
    gap: false,
  });
});

test("an overlapping frame appends only the lines beyond the view cursor", () => {
  const view = { ...EMPTY_TRANSCRIPT, lines: [{ lineSeq: 2, text: "second" }], cursor: 2 };
  const result = mergeFrame(view, {
    after: 1,
    page: {
      form: "Compact",
      sessionId: "ses_1",
      sessionState: "Running",
      turns: [{ turnId: "trn_1", lines: [...view.lines, { lineSeq: 3, text: "third" }] }],
      cursor: 3,
      finished: false,
    },
  });

  assert.deepEqual(result, {
    view: { ...view, lines: [...view.lines, { lineSeq: 3, text: "third" }], cursor: 3 },
    gap: false,
  });
});

test("a gapped frame leaves the view untouched and reports the gap", () => {
  const view = { ...EMPTY_TRANSCRIPT, lines: [{ lineSeq: 2, text: "second" }], cursor: 2 };
  const result = mergeFrame(view, {
    after: 3,
    page: {
      form: "Compact",
      sessionId: "ses_1",
      sessionState: "Running",
      turns: [{ turnId: "trn_1", lines: [{ lineSeq: 4, text: "fourth" }] }],
      cursor: 4,
      finished: false,
    },
  });

  assert.equal(result.gap, true);
  assert.equal(result.view, view);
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
