import assert from "node:assert/strict";
import { test } from "node:test";
import type { Steer } from "../src/api/port.ts";
import {
  argumentsOf,
  blocksOf,
  countBefore,
  EMPTY_TRANSCRIPT,
  endBlocksOf,
  lastWorkOf,
  mergePage,
  senderOf,
  type TranscriptBlock,
  toolLabel,
} from "../src/transcript.ts";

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
        createdAt: 5,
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
    outcomes: [],
  });

  assert.deepEqual(blocks, [
    { kind: "Prompt", id: "trn_1", text: "Fix it", at: 1 },
    { kind: "Agent", id: "trn_1-1-0", at: 5, lineSeq: 1, texts: [{ id: "trn_1-1-0", text: "Looking." }] },
    {
      kind: "Tool",
      id: "trn_1-1-1",
      at: 5,
      calls: [
        { id: "trn_1-1-1", lineSeq: 1, tool: "Read", argument: "a.ts" },
        { id: "trn_1-2-0", lineSeq: 2, tool: "Edit", argument: "a.ts" },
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

const call = (callId: string, argument: string) => ({ kind: "ToolCall" as const, tool: "Bash", argument, callId });
const outcomesOf = (blocks: TranscriptBlock[]) =>
  blocks
    .flatMap((block) => (block.kind === "Tool" ? block.calls : []))
    .map(({ argument, outcome }) => [argument, outcome?.lineSeq]);

test("an outcome belongs to the last call with its ID on its own line or an earlier one, also from a later page", () => {
  const outcome = (callId: string, lineSeq: number) => ({ callId, lineSeq, failed: false, isCut: false });
  const page = (lines: object[], outcomes: object[], cursor: number) =>
    ({
      form: "Compact",
      sessionId: "ses_1",
      sessionState: "Running",
      turns: [{ turnId: "trn_1", lines, outcomes }],
      cursor,
      finished: false,
    }) as Parameters<typeof mergePage>[1];
  const view = [
    page(
      [
        { lineSeq: 1, text: "", parts: [call("a", "first")] },
        { lineSeq: 3, text: "", parts: [call("a", "second"), call("b", "one line")] },
      ],
      [outcome("a", 2), outcome("b", 3)],
      3,
    ),
    page([], [outcome("a", 3), outcome("a", 4), outcome("gone", 4)], 4),
    page([{ lineSeq: 5, text: "", parts: [call("a", "third")] }], [], 5),
  ].reduce(mergePage, EMPTY_TRANSCRIPT);

  const blocks = blocksOf({ turnId: "trn_1", prompt: undefined, promptedAt: 1, steers: [], ...view });

  assert.deepEqual(outcomesOf(blocks), [
    ["first", 2],
    ["second", 4],
    ["one line", 3],
    ["third", undefined],
  ]);
});

test("a tool shows by the last part of its name, whichever harness named it", () => {
  assert.deepEqual(
    ["Bash", "mcp__recall__recall_save", "mcp__team_chat__send", "recall.recall_search", "shop.list"].map(toolLabel),
    ["Bash", "save", "send", "search", "list"],
  );
});

test("the full arguments of a call show by name, and cut arguments as they are", () => {
  const command = { id: "1", lineSeq: 1, tool: "Bash", argument: "npm run", description: "Run the checks" };
  assert.deepEqual(
    [
      argumentsOf(command, undefined),
      argumentsOf(command, '{"command":"npm run\\nnpm test","description":"Run the checks"}'),
      argumentsOf(command, '{"command":"npm run","timeout":5}'),
      argumentsOf(command, '{"command":"npm ru'),
    ],
    [
      [{ text: "npm run" }],
      [{ text: "npm run\nnpm test" }],
      [
        { name: "command", text: "npm run" },
        { name: "timeout", text: "5" },
      ],
      [{ text: '{"command":"npm ru' }],
    ],
  );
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
    outcomes: [],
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
    outcomes: [],
  });

  assert.deepEqual(
    blocks.map(({ id }) => id),
    ["trn_1", "trn_1-1-0", "early", "late"],
  );
});

const calls = (...lineSeqs: number[]) =>
  lineSeqs.map((lineSeq) => ({
    lineSeq,
    createdAt: lineSeq * 10,
    text: "",
    parts: [{ kind: "ToolCall" as const, tool: "Bash", argument: `step ${lineSeq}` }],
  }));

test("a steer after a running command leaves the command as the last work", () => {
  const blocks = blocksOf({
    turnId: "trn_1",
    prompt: "Fix it",
    promptedAt: 1,
    steers: [steer("Also the docs", "Pending", 25)],
    lines: calls(1, 2),
    outcomes: [],
  });

  assert.equal(blocks.at(-1)?.kind, "Steer");
  assert.equal(lastWorkOf(blocks)?.id, "trn_1-1-0");
});

test("the end of a turn stays as it was once its beginning arrives, also inside a run of calls", () => {
  const turn = {
    turnId: "trn_1",
    prompt: "Fix it",
    promptedAt: 1,
    steers: [steer("Early", "Delivered", 495), steer("Late", "Delivered", 525)],
    outcomes: [],
  };
  const end = [...calls(51, 52), { lineSeq: 53, createdAt: 530, text: "Done." }];
  const [prompt, ...shown] = endBlocksOf({ ...turn, lines: end });
  const whole = blocksOf({ ...turn, lines: [...calls(49, 50), ...end], endFrom: 51 });

  assert.equal(prompt?.kind, "Prompt");
  assert.deepEqual(
    shown.map(({ id }) => id),
    ["trn_1-51-0", "Late", "trn_1-53-0"],
  );
  assert.deepEqual(whole.slice(-shown.length), shown);
  assert.deepEqual(
    whole.slice(0, -shown.length).map(({ id }) => id),
    ["trn_1", "trn_1-49-0", "Early", "trn_1-50-0"],
  );
});

test("the steps stay folded when the step that a running turn opened at became its answer", () => {
  const steps = blocksOf({
    turnId: "trn_1",
    prompt: undefined,
    promptedAt: 1,
    steers: [steer("Also the docs", "Delivered", 15)],
    lines: calls(1, 2),
    outcomes: [],
  });

  assert.equal(countBefore(steps, "trn_1-2-0"), 2);
  assert.equal(countBefore(steps, "trn_1-3-0"), 3);
  assert.equal(countBefore(steps, undefined), 0);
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
