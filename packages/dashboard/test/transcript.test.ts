import assert from "node:assert/strict";
import { test } from "node:test";
import type { Steer } from "../src/api/port.ts";
import { blocksOf, EMPTY_TRANSCRIPT, mergePage, placeSteers } from "../src/transcript.ts";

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

const steer = (steerId: string, state: Steer["state"]): Steer => ({
  steerId,
  turnId: "trn_1",
  prompt: steerId,
  state,
  createdAt: 2,
});

test("lines group into messages, and a line without parts is one agent message", () => {
  const blocks = blocksOf({
    turnId: "trn_1",
    prompt: "Fix it",
    promptedAt: 1,
    steers: [],
    lines: [
      {
        lineSeq: 1,
        text: "",
        parts: [
          { kind: "Text", text: "Looking." },
          { kind: "ToolCall", tool: "Read", argument: "a.ts" },
        ],
      },
      { lineSeq: 2, text: "", parts: [{ kind: "ToolCall", tool: "Edit", argument: "a.ts" }] },
      { lineSeq: 3, text: "[Bash] npm test" },
      { lineSeq: 4, text: "", parts: [{ kind: "Report", text: "Done in 2 min." }] },
    ],
  });

  assert.deepEqual(blocks, [
    { kind: "Prompt", id: "trn_1", text: "Fix it", at: 1 },
    { kind: "Agent", id: "trn_1-1-0", texts: [{ id: "trn_1-1-0", text: "Looking." }] },
    {
      kind: "Tool",
      id: "trn_1-1-1",
      calls: [
        { id: "trn_1-1-1", tool: "Read", argument: "a.ts" },
        { id: "trn_1-2-0", tool: "Edit", argument: "a.ts" },
      ],
    },
    { kind: "Agent", id: "trn_1-3-0", texts: [{ id: "trn_1-3-0", text: "[Bash] npm test" }] },
    { kind: "Note", id: "trn_1-4-0", text: "Done in 2 min." },
  ]);
});

test("a steer stays last until the agent reads it, then keeps the place it was sent at", () => {
  const order = (steers: Steer[], known?: ReturnType<typeof placeSteers>): string[] =>
    blocksOf({
      turnId: "trn_1",
      prompt: "Fix it",
      promptedAt: 1,
      steers: placeSteers(known, steers, 1),
      lines: [
        { lineSeq: 1, text: "one" },
        { lineSeq: 2, text: "two" },
      ],
    }).map((block) => (block.kind === "Steer" ? block.id : block.kind));

  const early = placeSteers(undefined, [steer("early", "Delivered")], 1);
  assert.deepEqual(order([steer("early", "Delivered")]), ["Prompt", "early", "Agent"]);
  assert.deepEqual(order([steer("early", "Delivered"), steer("late", "Pending")], early), [
    "Prompt",
    "early",
    "Agent",
    "late",
  ]);
  assert.deepEqual(order([steer("early", "Delivered"), steer("late", "Delivered")], early), [
    "Prompt",
    "early",
    "Agent",
    "late",
    "Agent",
  ]);
});
