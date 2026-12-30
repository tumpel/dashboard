import assert from "node:assert/strict";
import { test } from "node:test";
import type { Steer } from "../src/api/port.ts";
import { blocksOf, EMPTY_TRANSCRIPT, mergePage, senderOf, turnParts, workText } from "../src/transcript.ts";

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

const steer = (steerId: string, state: Steer["state"], createdAt: number): Steer => ({
  steerId,
  turnId: "trn_1",
  prompt: steerId,
  state,
  createdAt,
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
      { lineSeq: 4, text: "", parts: [{ kind: "Report", text: "[error] Credit balance is too low" }] },
      { lineSeq: 5, text: "", parts: [{ kind: "Report", text: "[result] 10 in", usage: {} }] },
    ],
  });

  assert.deepEqual(blocks, [
    { kind: "Prompt", id: "trn_1", text: "Fix it", at: 1 },
    { kind: "Agent", id: "trn_1-1-0", at: undefined, lineSeq: 1, texts: [{ id: "trn_1-1-0", text: "Looking." }] },
    {
      kind: "Tool",
      id: "trn_1-1-1",
      at: undefined,
      calls: [
        { id: "trn_1-1-1", tool: "Read", argument: "a.ts" },
        { id: "trn_1-2-0", tool: "Edit", argument: "a.ts" },
      ],
    },
    {
      kind: "Agent",
      id: "trn_1-3-0",
      at: undefined,
      lineSeq: 3,
      texts: [{ id: "trn_1-3-0", text: "[Bash] npm test" }],
    },
    { kind: "Note", id: "trn_1-4-0", text: "[error] Credit balance is too low" },
  ]);
});

test("a finished turn folds its steps before the answer, and says its time, calls and failed calls", () => {
  const work = {
    startedAt: "2026-11-15T10:00:00Z",
    endedAt: "2026-11-15T11:55:00Z",
    toolCalls: 101,
    failedToolCalls: 3,
    answerLineSeq: 2,
  };
  const blocks = blocksOf({
    turnId: "trn_1",
    prompt: "Fix it",
    promptedAt: 1,
    steers: [],
    lines: [
      { lineSeq: 1, text: "", parts: [{ kind: "ToolCall", tool: "Bash", argument: "npm test" }] },
      { lineSeq: 2, text: "Done." },
    ],
  });
  const kindsOf = (parts: ReturnType<typeof turnParts>) =>
    [parts.prompt, parts.work, parts.answer].map((part) => part.map(({ kind }) => kind));

  assert.equal(workText(work), "Worked 1 h 55 min, 101 tool calls, 3 failed");
  assert.equal(workText({ startedAt: work.startedAt, endedAt: work.endedAt }), "Worked 1 h 55 min");
  assert.deepEqual(kindsOf(turnParts(blocks, work)), [["Prompt"], ["Tool"], ["Agent"]]);
  assert.deepEqual(kindsOf(turnParts(blocks, undefined)), [["Prompt"], ["Tool", "Agent"], []]);
});

test("a steer sits before the lines that arrived after it was sent, whatever its state", () => {
  const blocks = blocksOf({
    turnId: "trn_1",
    prompt: "Fix it",
    promptedAt: 1,
    steers: [steer("early", "Delivered", 15), steer("same-gap", "Delivered", 18), steer("late", "Pending", 40)],
    lines: [
      { lineSeq: 1, text: "one", createdAt: 10 },
      { lineSeq: 2, text: "two", createdAt: 20 },
      { lineSeq: 3, text: "three", createdAt: 20 },
    ],
  });

  assert.deepEqual(
    blocks.map(({ id }) => id),
    ["trn_1", "trn_1-1-0", "early", "same-gap", "trn_1-2-0", "late"],
  );
});

test("steers follow the lines of a control plane that sends no line times", () => {
  const blocks = blocksOf({
    turnId: "trn_1",
    prompt: "Fix it",
    promptedAt: 1,
    steers: [steer("early", "Delivered", 15), steer("late", "Pending", 40)],
    lines: [{ lineSeq: 1, text: "one" }],
  });

  assert.deepEqual(
    blocks.map(({ id }) => id),
    ["trn_1", "trn_1-1-0", "early", "late"],
  );
});

test("only the signed-in person's prompt reads You, and a turn without a known sender stays neutral", () => {
  const reader = { principalId: "prn_me", sessionId: "ses_1" };
  const labels = [
    senderOf({ kind: "Person", principalId: "prn_me" }, reader),
    senderOf({ kind: "Person", principalId: "prn_other" }, reader),
    senderOf({ kind: "Turn", sessionId: "ses_1", turnId: "trn_1" }, reader),
    senderOf({ kind: "Turn", sessionId: "ses_2", turnId: "trn_2" }, reader),
    senderOf({ kind: "Subscription", subscriptionId: "sub_1" }, reader),
    senderOf(undefined, reader),
    senderOf({ kind: "Unrecognised", value: "FromANewerControlPlane" }, reader),
  ];

  assert.deepEqual(labels, [
    "You",
    "Another person",
    "This session",
    "Another session",
    "Subscription",
    "Prompt",
    "Prompt",
  ]);
});
