import assert from "node:assert/strict";
import { test } from "node:test";
import type { Steer } from "../src/api/port.ts";
import { blocksOf, EMPTY_TRANSCRIPT, mergePage, senderOf } from "../src/transcript.ts";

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
    { kind: "Note", id: "trn_1-4-0", text: "[error] Credit balance is too low" },
  ]);
});

test("a completed turn closes with its time and summed cost, and with no cost while lines are missing or unpriced", () => {
  const priced = [
    { lineSeq: 1, text: "", parts: [{ kind: "Report" as const, text: "[step]", usage: { costMicroUsd: 300_000 } }] },
    { lineSeq: 2, text: "", parts: [{ kind: "Report" as const, text: "[step]", usage: { costMicroUsd: 120_000 } }] },
  ];
  const unpriced = [{ lineSeq: 1, text: "", parts: [{ kind: "Report" as const, text: "[result]", usage: {} }] }];
  const turn = { turnId: "trn_1", prompt: undefined, promptedAt: 1, steers: [] };

  assert.deepEqual(
    [
      blocksOf({ ...turn, lines: priced, ended: { name: "Turn 1", spentMs: 960_000, linesComplete: true } }),
      blocksOf({ ...turn, lines: priced, ended: { name: "Turn 1", spentMs: 7_500_000, linesComplete: false } }),
      blocksOf({ ...turn, lines: unpriced, ended: { name: "This turn", spentMs: 45_000, linesComplete: true } }),
      blocksOf({ ...turn, lines: priced }),
    ],
    [
      [{ kind: "Note", id: "trn_1-end", text: "Turn 1 finished in 16 min. $0.42" }],
      [{ kind: "Note", id: "trn_1-end", text: "Turn 1 finished in 2 h 5 min." }],
      [{ kind: "Note", id: "trn_1-end", text: "This turn finished in 45 s." }],
      [],
    ],
  );
});

test("a turn that costs too little to show closes with less than a cent, and a free one with nothing spent", () => {
  const closed = (costMicroUsd: number) =>
    blocksOf({
      turnId: "trn_1",
      prompt: undefined,
      promptedAt: 1,
      steers: [],
      lines: [{ lineSeq: 1, text: "", parts: [{ kind: "Report", text: "[result]", usage: { costMicroUsd } }] }],
      ended: { name: "Turn 1", spentMs: 45_000, linesComplete: true },
    }).map((block) => (block.kind === "Note" ? block.text : block.kind));

  assert.deepEqual(closed(4_200), ["Turn 1 finished in 45 s. less than $0.01"]);
  assert.deepEqual(closed(0), ["Turn 1 finished in 45 s. $0.00"]);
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
