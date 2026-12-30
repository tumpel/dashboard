import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, type TestContext, test } from "node:test";
import type { Root } from "react-dom/client";
import type { EventListener } from "../src/api/port.ts";
import { sessionKey } from "../src/session-list.ts";
import { fireEvent, renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";
import { page, withoutPrompt } from "./page.ts";

const { flushSync } = await import("react-dom");

const ids = { tenantId: "tnt_a", sessionId: "ses_a", boxId: "box_a" };
const turns = Array.from({ length: 20 }, (_, index) => ({
  ...ids,
  turnId: `trn_${20 - index}`,
  prompt: `Prompt ${20 - index}`,
  state: index === 0 ? "Running" : "Completed",
  lineCount: 0,
  createdAt: 20 - index,
  updatedAt: 20 - index,
}));
const session = {
  ...ids,
  name: "wise owl",
  principalId: "prn_a",
  hostId: "hst_a",
  personaId: "prs_a",
  repository: "https://github.com/owner/repo-name",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  state: "Running",
  lastTurnId: "trn_20",
  lastTurnState: "Running",
  lastTurnAt: "2026-12-01T12:00:00Z",
  lastTurn: withoutPrompt(turns[0] ?? {}),
  boxRetention: "Auto",
  boxMemoryMib: 4096,
  createdAt: 1,
  updatedAt: 2,
};
const harness = {
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  credentialChoice: "CatalogOrder",
  credentials: [
    {
      provider: "Anthropic",
      kind: "ApiKey",
      variable: "ANTHROPIC_API_KEY",
      fixed: [],
      arguments: [],
      costBasis: "Billed",
      modelSupport: { kind: "ProviderChecked" },
    },
  ],
  personaFilePaths: [],
  installRecipe: { kind: "Npm", package: "claude-code", packageVersion: "2.1.4" },
  compactTranscript: true,
  goals: false,
};
const answers: Record<string, unknown> = {
  "/v1/sessions UpdatedDescending": page([session]),
  "/v1/personas": page([]),
  "/v1/harnesses": page([harness]),
  "/v1/sessions/ses_a/view": {
    session,
    turns: { items: turns.map(withoutPrompt), nextCursor: "before trn_1" },
    snapshots: page([]),
    credentialHandovers: page([]),
    stopFailures: page([]),
    triggers: page([]),
  },
  "/v1/turns/trn_20": turns[0],
  "/v1/turns/trn_20/steers CreatedAscending": page([]),
};
let hasOutput = false;
const transcriptOf = (turnId: string | null, after: number) => ({
  form: "Compact",
  sessionId: "ses_a",
  sessionState: "Running",
  turns: hasOutput && after === 0 ? [{ turnId, lines: [{ lineSeq: 1, text: `Output of ${turnId}` }] }] : [],
  cursor: hasOutput ? Math.max(1, after) : after,
  finished: (answers[`/v1/turns/${turnId}`] as { state: string }).state === "Completed",
});

let transcriptQueries: string[] = [];
let answerTranscript: ((query: URLSearchParams) => object) | undefined;

let controlPlane: Server;
let root: Root | undefined;
let listener: EventListener | undefined;
const requests: string[] = [];
const shellAndList = ["/v1/whoami", "/v1/whoami/tenants", "/v1/sessions UpdatedDescending"];
const pageRequests = () => requests.filter((path) => !shellAndList.includes(path)).sort();

before(async () => {
  controlPlane = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://127.0.0.1");
    const turnId = searchParams.get("turnId");
    let sent = "";
    for await (const chunk of request) sent += chunk;
    const read = [pathname, turnId ?? searchParams.get("order"), turnId === null && searchParams.get("after"), sent]
      .filter(Boolean)
      .join(" ");
    requests.push(read);
    const isTranscript = pathname.endsWith("/transcript");
    if (isTranscript) {
      const full = searchParams.has("full") ? " full" : "";
      transcriptQueries.push(`${turnId} after ${searchParams.get("after")}${full}`);
    }
    const answer = isTranscript
      ? (answerTranscript?.(searchParams) ?? transcriptOf(turnId, Number(searchParams.get("after"))))
      : await answers[read];
    response.writeHead(answer === undefined ? 404 : 200, { "content-type": "application/json" });
    response.end(JSON.stringify(answer ?? {}));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
});

after(async () => {
  root?.unmount();
  await new Promise((resolve) => setTimeout(resolve, 10));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

const open = (path: string) => {
  root?.unmount();
  document.body.innerHTML = "";
  requests.length = 0;
  const origin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const rendered = renderAppWithClient(origin, path, undefined, {
    followEvents: (events) => {
      listener = events;
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
  });
  root = rendered.root;
  return rendered.client;
};

test("opening a session whose turn just started reads the page's seven answers once", async () => {
  open("/t/tnt_a/sessions/ses_a");

  await screen.findByText("Prompt 20", undefined, { timeout: 20_000 });
  assert.deepEqual(pageRequests(), [
    "/v1/harnesses",
    "/v1/personas",
    "/v1/sessions/ses_a/transcript trn_20",
    "/v1/sessions/ses_a/view",
    "/v1/subscriptions",
    "/v1/turns/trn_20",
    "/v1/turns/trn_20/steers CreatedAscending",
  ]);
});

const foreman = {
  personaId: "prs_a",
  tenantId: "tnt_a",
  name: "foreman",
  harness: "ClaudeCode",
  secretSetId: "sst_a",
  secretSetIds: ["sst_a"],
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  sessionLifecycle: {},
  resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
  tumpelMcp: false,
  files: [],
  createdAt: 1,
  updatedAt: 1,
};

test("the session header links its persona and repository, and shows a deleted persona as text", async (t) => {
  t.after(() => {
    answers["/v1/personas"] = page([]);
  });
  answers["/v1/personas"] = page([foreman]);
  open("/t/tnt_a/sessions/ses_a");

  const persona = await screen.findByRole("link", { name: "foreman" }, { timeout: 20_000 });
  assert.equal(persona.getAttribute("href"), "/t/tnt_a/personas/prs_a");
  const repository = screen.getByRole("link", { name: "owner/repo-name" });
  assert.equal(repository.getAttribute("href"), "https://github.com/owner/repo-name");

  answers["/v1/personas"] = page([]);
  open("/t/tnt_a/sessions/ses_a");
  await screen.findByText("Deleted persona", undefined, { timeout: 20_000 });
});

const viewOf = (items: object[], nextCursor: string | null, changes: object = {}) => ({
  ...(answers["/v1/sessions/ses_a/view"] as object),
  session: { ...session, ...changes },
  turns: { items: items.map(withoutPrompt), nextCursor },
});
const turnReads = (turnId: string) => [
  `/v1/sessions/ses_a/transcript ${turnId}`,
  `/v1/turns/${turnId}`,
  `/v1/turns/${turnId}/steers CreatedAscending`,
];
const eventOf = { eventId: 1, tenantId: "tnt_a", sessionId: "ses_a", createdAt: 1 };
const answerTurn = (turn: { turnId: string; [field: string]: unknown }) => {
  answers[`/v1/turns/${turn.turnId}`] = turn;
  answers[`/v1/turns/${turn.turnId}/steers CreatedAscending`] = page([]);
};

test("a running turn shows above a full page of waiting and cancelled prompts", async () => {
  const folded = { state: "Failed", reason: "Cancelled", detail: "Folded.", failedAt: "2026-12-01T12:00:00Z" };
  const waiting = Array.from({ length: 20 }, (_, index) => ({
    ...ids,
    turnId: `trn_${40 - index}`,
    prompt: `Prompt ${40 - index}`,
    lineCount: 0,
    createdAt: 40 - index,
    updatedAt: 40 - index,
    ...(index < 18 ? { state: "Offered" } : folded),
  }));
  hasOutput = true;
  waiting.forEach(answerTurn);
  answers["/v1/sessions/ses_a/view"] = viewOf(waiting, "before trn_21");
  answers["/v1/sessions/ses_a/turns CreatedDescending before trn_21"] = page(turns.map(withoutPrompt));
  open("/t/tnt_a/sessions/ses_a");

  await screen.findByText("Output of trn_20", undefined, { timeout: 20_000 });
  await screen.findByText("Prompt 40");
  screen.getByText("Prompt 21");
  screen.getByRole("textbox", { name: "Steer the running turn" });
  assert.deepEqual(
    pageRequests(),
    [
      "/v1/harnesses",
      "/v1/personas",
      "/v1/sessions/ses_a/view",
      "/v1/subscriptions",
      "/v1/sessions/ses_a/turns CreatedDescending before trn_21",
      ...turnReads("trn_20"),
      "/v1/sessions/ses_a/transcript trn_20",
      ...waiting.map(({ turnId }) => `/v1/turns/${turnId}`),
      "/v1/turns/trn_22/steers CreatedAscending",
      "/v1/turns/trn_21/steers CreatedAscending",
    ].sort(),
  );
});

test("a session whose last turn was cancelled without output opens at the turn before it and shows its steers", async () => {
  hasOutput = true;
  const folded = {
    ...turns[1],
    turnId: "trn_folded",
    prompt: "Folded prompt",
    state: "Failed",
    reason: "Cancelled",
    detail: "This prompt joined another turn.",
    foldedInto: "trn_ran",
    failedAt: "2026-12-01T12:00:00Z",
  };
  const ran = { ...turns[0], turnId: "trn_ran", prompt: "Prompt that ran", state: "Completed" };
  [folded, ran].forEach(answerTurn);
  answers["/v1/turns/trn_folded/steers CreatedAscending"] = page([
    { steerId: "str_a", turnId: "trn_folded", prompt: "Early steer", state: "Pending", createdAt: 20 },
  ]);
  answers["/v1/sessions/ses_a/view"] = viewOf([folded, ran, ...turns.slice(1, 19)], "before trn_2", {
    state: "Idle",
    lastTurnId: "trn_ran",
    lastTurn: withoutPrompt(ran),
  });
  open("/t/tnt_a/sessions/ses_a");

  await screen.findByText("Output of trn_ran", undefined, { timeout: 20_000 });
  await screen.findByText("Folded prompt");
  screen.getByText("Early steer");
  const joined = screen.getByRole("link", { name: "the turn above" });
  assert.equal(joined.getAttribute("href"), "/t/tnt_a/sessions/ses_a/turns/trn_ran");
  assert.deepEqual(
    pageRequests(),
    [
      "/v1/harnesses",
      "/v1/personas",
      "/v1/sessions/ses_a/view",
      "/v1/subscriptions",
      ...turnReads("trn_ran"),
      "/v1/turns/trn_folded",
      "/v1/turns/trn_folded/steers CreatedAscending",
    ].sort(),
  );
});

test("a linked waiting turn past the first page shows its output once it starts and its end once it ends", async () => {
  hasOutput = true;
  const linked = { ...turns[0], turnId: "trn_linked", prompt: "Linked prompt" };
  answerTurn({ ...linked, state: "Offered" });
  const newer = Array.from({ length: 20 }, (_, index) => ({ ...linked, turnId: `trn_new_${index}`, state: "Offered" }));
  const answerLinked = (state: object, changes?: object) => {
    answers["/v1/sessions/ses_a/view"] = viewOf(newer, "before trn_linked", changes);
    answers["/v1/sessions/ses_a/turns CreatedDescending before trn_linked"] = page(
      [{ ...linked, ...state }, ...turns.slice(1)].map(withoutPrompt),
    );
  };
  answerLinked({ state: "Offered" });
  open("/t/tnt_a/sessions/ses_a/turns/trn_linked");
  await screen.findByText("Linked prompt", undefined, { timeout: 20_000 });
  screen.getByText("This is one turn of the session.");
  screen.getByRole("textbox", { name: "Queue the next prompt" });

  requests.length = 0;
  answerLinked({ state: "Running" });
  listener?.onEvent({ event: "TurnStarted", ...eventOf, turnId: "trn_linked" });
  await waitFor(() => assert.ok(requests.includes("/v1/sessions/ses_a/transcript trn_linked")), { timeout: 8_000 });
  await screen.findByText("Output of trn_linked");
  screen.getByRole("textbox", { name: "Steer the running turn" });

  answerLinked({ state: "Completed" }, { state: "Idle" });
  listener?.onEvent({ event: "TurnCompleted", ...eventOf, turnId: "trn_linked" });
  await screen.findByRole("textbox", { name: "Send the next prompt" }, { timeout: 8_000 });
});

const idle = { state: "Idle", lastTurnId: "trn_c3" };
const costing = (id: number) => ({
  ...turns[1],
  turnId: `trn_c${id}`,
  prompt: `Costing prompt ${id}`,
  cost: { costBasis: "Billed", costMicroUsd: id * 1_000_000 },
});
const restOfTurns = "/v1/sessions/ses_a/turns CreatedDescending before trn_c2";
const answerCosting = () => {
  hasOutput = true;
  [1, 2, 3, 4].map(costing).forEach(answerTurn);
  answers[restOfTurns] = page([withoutPrompt(costing(1))]);
  answers["/v1/sessions/ses_a/view"] = viewOf([costing(3), costing(2)], "before trn_c2", idle);
};
const scrollToTop = (t: TestContext) => {
  let reachTop: (() => void) | undefined;
  const { IntersectionObserver } = globalThis;
  globalThis.IntersectionObserver = class extends IntersectionObserver {
    readonly #report: IntersectionObserverCallback;
    constructor(report: IntersectionObserverCallback) {
      super(report);
      this.#report = report;
    }
    override observe(target: Element): void {
      reachTop = () => this.#report([{ target, isIntersecting: true } as IntersectionObserverEntry], this);
    }
    override disconnect(): void {
      reachTop = undefined;
    }
  };
  t.after(() => {
    globalThis.IntersectionObserver = IntersectionObserver;
  });
  return async (prompt: string) => {
    await waitFor(
      () => {
        flushSync(() => reachTop?.());
        assert.ok(screen.queryByText(prompt) !== null);
      },
      { timeout: 10_000 },
    );
  };
};

test("the details panel's cost counts every turn, and the transcript and a refresh read none of them again", async (t) => {
  const scrollTo = scrollToTop(t);
  answerCosting();
  const client = open("/t/tnt_a/sessions/ses_a?panel=details");
  await screen.findByText("$6.00", undefined, { timeout: 20_000 });
  await scrollTo("Costing prompt 1");

  answers["/v1/sessions/ses_a/view"] = viewOf([costing(4), costing(3)], "before trn_c3", {
    ...idle,
    lastTurnId: "trn_c4",
  });
  await client.invalidateQueries({ queryKey: sessionKey("tnt_a", "ses_a") });
  await screen.findByText("$10.00", undefined, { timeout: 10_000 });
  await screen.findByText("Output of trn_c4", undefined, { timeout: 10_000 });
  assert.deepEqual(
    requests.filter((path) => path.startsWith("/v1/sessions/ses_a/turns")),
    [restOfTurns],
  );
});

test("the details panel keeps every snapshot while a new one moves the first page", async () => {
  hasOutput = true;
  const snapshots = [4, 3, 2, 1].map((id) => ({
    ...ids,
    snapshotId: `snp_${id}`,
    turnId: "trn_19",
    snapshotSeq: id,
    storageKey: `key/${id}`,
    outcome: {
      state: "Failed",
      reason: "UploadExpired",
      detail: `Snapshot ${id} expired.`,
      failedAt: "2026-12-01T12:00:00Z",
    },
    createdAt: id,
    updatedAt: id,
  }));
  const viewWith = (items: object[], nextCursor: string) => ({
    ...viewOf(turns.slice(1), null, { state: "Idle", lastTurnId: "trn_19" }),
    snapshots: { items, nextCursor },
  });
  const shown = () => screen.getAllByText(/^Snapshot \d expired\.$/).map(({ textContent }) => textContent);
  answerTurn(turns[1] ?? { turnId: "" });
  answers["/v1/sessions/ses_a/view"] = viewWith(snapshots.slice(1, 3), "before snp_2");
  answers["/v1/sessions/ses_a/snapshots before snp_2"] = page(snapshots.slice(3));
  const client = open("/t/tnt_a/sessions/ses_a?panel=details");
  await screen.findByText("Snapshot 1 expired.", undefined, { timeout: 20_000 });

  const rest = Promise.withResolvers<object>();
  answers["/v1/sessions/ses_a/view"] = viewWith(snapshots.slice(0, 2), "before snp_3");
  answers["/v1/sessions/ses_a/snapshots before snp_3"] = rest.promise;
  await client.invalidateQueries({ queryKey: sessionKey("tnt_a", "ses_a") });
  await waitFor(() => assert.ok(requests.includes("/v1/sessions/ses_a/snapshots before snp_3")));
  assert.deepEqual(shown(), ["Snapshot 3 expired.", "Snapshot 2 expired.", "Snapshot 1 expired."]);

  rest.resolve(page(snapshots.slice(2)));
  await screen.findByText("Snapshot 4 expired.");
  assert.equal(shown().length, 4);
});

test("a failed refresh stays on the page until a retry works, also while earlier turns load", async (t) => {
  const scrollTo = scrollToTop(t);
  answerCosting();
  const client = open("/t/tnt_a/sessions/ses_a");
  await screen.findByText("Output of trn_c3", undefined, { timeout: 20_000 });

  const { "/v1/sessions/ses_a/view": view } = answers;
  answers["/v1/sessions/ses_a/view"] = undefined;
  await client.invalidateQueries({ queryKey: sessionKey("tnt_a", "ses_a") });
  await screen.findByRole("alert");
  await scrollTo("Costing prompt 1");
  screen.getByRole("alert");

  answers["/v1/sessions/ses_a/view"] = view;
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => assert.equal(screen.queryAllByRole("alert").length, 0));
});

test("a title typed while earlier ones save stays in the field, also when it repeats one of them", async () => {
  answerCosting();
  const unreadable = "https://tracker.example.com:99999/items/1";
  const titled = (title: string) => ({ ...session, ...idle, lastTurn: turns[0], spineItem: unreadable, title });
  const save = (title: string) => `/v1/sessions/ses_a/title ${JSON.stringify({ title })}`;
  const saves = () => requests.filter((path) => path.startsWith("/v1/sessions/ses_a/title"));
  const second = Promise.withResolvers<object>();
  answers["/v1/sessions/ses_a/view"] = viewOf([costing(3)], null, titled("First title"));
  answers[save("Second title")] = second.promise;
  answers[save("Third title")] = titled("Third title");
  open("/t/tnt_a/sessions/ses_a?panel=details");

  const label = "What this session is called";
  const field = await screen.findByLabelText<HTMLInputElement>(label, undefined, { timeout: 20_000 });
  screen.getAllByText(unreadable);
  const type = (value: string) => fireEvent.input(field, { target: { value } });
  type("Second title");
  fireEvent.focusOut(field);
  await waitFor(() => assert.deepEqual(saves(), [save("Second title")]));
  type("Third title");
  fireEvent.focusOut(field);
  type("Second title");
  assert.deepEqual(saves(), [save("Second title")]);

  answers["/v1/sessions/ses_a/view"] = viewOf([costing(3)], null, titled("Third title"));
  second.resolve(titled("Second title"));
  await waitFor(() => assert.deepEqual(saves(), [save("Second title"), save("Third title")]));
  await screen.findByRole("heading", { name: "Third title", level: 1, hidden: true });
  assert.equal(field.isConnected, true);
  assert.equal(field.value, "Second title");
});

const worked = {
  ...turns[1],
  turnId: "trn_worked",
  prompt: "Mend the shop",
  work: {
    startedAt: "2026-12-01T10:00:00Z",
    endedAt: "2026-12-01T11:55:00Z",
    toolCalls: 2,
    failedToolCalls: 1,
    answerLineSeq: 5,
  },
};
const command = (callId: string, argument: string, description?: string) => ({
  kind: "ToolCall",
  tool: "Bash",
  argument,
  argumentName: "command",
  callId,
  ...(description !== undefined && { description }),
});
const workedLines = [
  { lineSeq: 1, text: "", parts: [{ kind: "Text", text: "I look first." }] },
  { lineSeq: 2, text: "", parts: [command("call_a", "npm run check", "Run the checks")] },
  { lineSeq: 4, text: "", parts: [command("call_b", "ls"), command("call_c", "pwd")] },
  { lineSeq: 5, text: "", parts: [{ kind: "Text", text: "The shop is mended." }] },
];
const workedOutcomes = [
  { callId: "call_a", lineSeq: 3, failed: true, isCut: true, text: "error: the first" },
  { callId: "call_b", lineSeq: 4, failed: false, isCut: true },
];
const fullParts: Record<number, object> = {
  2: { ...command("call_a", "npm run check", "Run the checks"), input: '{"command":"npm run check\\nnpm test"}' },
  4: { ...command("call_b", "ls"), input: '{"command":"ls"}' },
};
const fullTexts: Record<number, object> = {
  3: { text: "error: the first and all that follows", isCut: false },
};
const readWorked = (query: URLSearchParams) => {
  const cursor = Number(query.get("after"));
  const only = query.has("full") ? cursor + 1 : undefined;
  const isRead = ({ lineSeq }: { lineSeq: number }) => (only === undefined ? lineSeq > cursor : lineSeq === only);
  const lines = workedLines.filter(isRead).map((line) => {
    const full = only === undefined ? undefined : fullParts[line.lineSeq];
    return full === undefined ? line : { ...line, parts: [full] };
  });
  const outcomes = workedOutcomes.filter(isRead).map((outcome) => ({
    ...outcome,
    ...(only !== undefined && fullTexts[outcome.lineSeq]),
  }));
  return {
    form: "Compact",
    sessionId: "ses_a",
    sessionState: "Idle",
    turns: [{ turnId: "trn_worked", lines, outcomes }],
    cursor: only ?? 5,
    finished: only === undefined,
  };
};
const openWorked = (t: TestContext, path = "") => {
  t.after(() => {
    answerTranscript = undefined;
  });
  answerTranscript = readWorked;
  transcriptQueries = [];
  answerTurn(worked);
  answers["/v1/sessions/ses_a/view"] = viewOf([worked], null, {
    state: "Idle",
    lastTurnId: "trn_worked",
    lastTurn: withoutPrompt(worked),
  });
  return open(`/t/tnt_a/sessions/ses_a${path}`);
};

test("a finished turn reads only its answer, its steps once they open, and a call in full once that opens", async (t) => {
  openWorked(t);
  await screen.findByText("The shop is mended.", undefined, { timeout: 20_000 });
  assert.equal(screen.queryAllByText("I look first.").length, 0);
  assert.deepEqual(transcriptQueries, ["trn_worked after 4"]);

  const steps = screen.getByRole("button", { name: "Worked 1 h 55 min, 2 tool calls, 1 failed" });
  fireEvent.click(steps);
  await screen.findByText("I look first.");
  screen.getByText("The shop is mended.");
  screen.getByText("error: the first");
  assert.deepEqual(transcriptQueries.slice(1), ["trn_worked after 0"]);

  fireEvent.click(screen.getByRole("button", { name: /Run the checks/ }));
  await screen.findByText("error: the first and all that follows");
  await screen.findByText(/npm run check\s+npm test/);
  assert.deepEqual(transcriptQueries.slice(2).sort(), ["trn_worked after 1 full", "trn_worked after 2 full"]);

  fireEvent.click(screen.getByRole("button", { name: /^Bash ?ls$/ }));
  await screen.findByText("The result is not available here.");
  assert.deepEqual(transcriptQueries.slice(4), ["trn_worked after 3 full"]);
  fireEvent.click(screen.getByRole("button", { name: /^Bash ?pwd$/ }));
  await screen.findByText("No result was reported.");

  fireEvent.click(steps);
  await waitFor(() => assert.equal(screen.queryAllByText("I look first.").length, 0));
});

test("a cancelled turn says who stopped it, and says so plainly when nobody is recorded", async () => {
  const cancelled = { ...worked, state: "Failed", reason: "Cancelled", detail: "By user@example.com." };
  for (const { cancelledBy, line } of [
    { cancelledBy: { kind: "Person", principalId: "prn_b" }, line: "Another member stopped this turn" },
    { cancelledBy: { kind: "Turn", sessionId: "ses_b", turnId: "trn_b" }, line: "swift heron stopped this turn" },
    { cancelledBy: undefined, line: "This turn was stopped" },
  ]) {
    const last = { ...cancelled, failedAt: "2026-12-01T12:00:00Z", cancelledBy };
    answerTurn(last);
    answers["/v1/sessions/ses_b"] = { ...session, sessionId: "ses_b", name: "swift heron", lastTurn: turns[0] };
    answers["/v1/sessions/ses_a/view"] = viewOf([last], null, {
      state: "Idle",
      lastTurnId: "trn_worked",
      lastTurn: withoutPrompt(last),
    });
    open("/t/tnt_a/sessions/ses_a");

    await screen.findByText((_, element) => element?.tagName === "SPAN" && element.textContent === line, undefined, {
      timeout: 20_000,
    });
    screen.getByRole("button", { name: "Try again" });
    assert.equal(screen.queryAllByRole("alert").length, 0);
    assert.equal(document.body.textContent.includes("user@example.com"), false);
  }
});

test("a session opened from a crew leads back to it, and an answer starts in the message box", async (t) => {
  answers["/v1/crews/crw_a"] = {
    crewId: "crw_a",
    tenantId: "tnt_a",
    name: "Shop crew",
    foremanPersonaId: "prs_a",
    members: [{ personaId: "prs_b", description: "Builds" }],
    picker: { kind: "Foreman" },
    createdAt: 1,
    updatedAt: 1,
  };
  openWorked(t, "?crew=crw_a&crewWork=sub_a#answer");

  const back = await screen.findByRole("button", { name: "Shop crew" }, { timeout: 20_000 });
  assert.equal(back.getAttribute("href"), "/t/tnt_a/crews/crw_a#sub_a");
  const box = screen.getByRole("textbox", { name: "Send the next prompt" });
  await waitFor(() => assert.equal(document.activeElement, box));
});

test("a live event, a reconnect and a changed title read no finished answer and no opened call again", async (t) => {
  const older = { ...worked, turnId: "trn_older", prompt: "Look at the shop" };
  const running = { ...turns[0], turnId: "trn_live", prompt: "Paint the shop" };
  openWorked(t);
  [older, running].forEach(answerTurn);
  answers["/v1/sessions/ses_a/view"] = viewOf([running, worked, older], null, {
    lastTurnId: "trn_live",
    lastTurn: withoutPrompt(running),
  });
  answerTranscript = (query) =>
    query.get("turnId") === "trn_live" ? transcriptOf("trn_live", Number(query.get("after"))) : readWorked(query);
  const scrollTo = scrollToTop(t);
  const client = open("/t/tnt_a/sessions/ses_a");
  await scrollTo("Look at the shop");
  await waitFor(() => assert.equal(screen.getAllByText("The shop is mended.").length, 2), { timeout: 10_000 });
  fireEvent.click(screen.getAllByRole("button", { name: /^Worked/ })[1] as HTMLElement);
  fireEvent.click(await screen.findByRole("button", { name: /Run the checks/ }));
  await screen.findByText("error: the first and all that follows");

  const readAgain = async (happen: () => void) => {
    requests.length = 0;
    transcriptQueries = [];
    happen();
    await waitFor(() => assert.ok(requests.includes("/v1/sessions/ses_a/view")), { timeout: 8_000 });
    for (let seen = 0; seen !== requests.length; ) {
      seen = requests.length;
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    }
    return transcriptQueries.filter((read) => !read.startsWith("trn_live"));
  };
  assert.deepEqual(
    await readAgain(() => listener?.onEvent({ event: "TurnStarted", ...eventOf, turnId: "trn_live" })),
    [],
  );
  assert.deepEqual(await readAgain(() => listener?.onReady()), []);
  assert.deepEqual(
    await readAgain(() => void client.invalidateQueries({ queryKey: sessionKey("tnt_a", "ses_a") })),
    [],
  );
});

test("an answer stays on the page when its steps cannot be read, and Retry reads them", async (t) => {
  openWorked(t);
  await screen.findByText("The shop is mended.", undefined, { timeout: 20_000 });
  let refuse = true;
  answerTranscript = (query) => (refuse && query.get("after") === "0" ? { form: 1 } : readWorked(query));

  fireEvent.click(screen.getByRole("button", { name: /^Worked/ }));
  const retry = await screen.findByRole("button", { name: "Retry" }, { timeout: 10_000 });
  screen.getByText("The shop is mended.");

  refuse = false;
  fireEvent.click(retry);
  await screen.findByText("I look first.", undefined, { timeout: 10_000 });
  screen.getByText("The shop is mended.");
});

test("a link to one turn offers no second try of the cancelled turn after it", async (t) => {
  const last = {
    ...worked,
    turnId: "trn_stopped",
    state: "Failed",
    reason: "Cancelled",
    detail: "Stopped.",
    failedAt: "2026-12-01T12:00:00Z",
  };
  openWorked(t);
  answerTurn(last);
  answers["/v1/sessions/ses_a/view"] = viewOf([last, ...turns.slice(1)], "before trn_1", {
    state: "Idle",
    lastTurnId: "trn_stopped",
    lastTurn: withoutPrompt(last),
  });
  open("/t/tnt_a/sessions/ses_a/turns/trn_worked");
  await screen.findByText("The shop is mended.", undefined, { timeout: 20_000 });
  screen.getByText("This is one turn of the session.");
  assert.equal(screen.queryAllByRole("button", { name: "Try again" }).length, 0);
});

test("a turn link in the details keeps the way back to the crew", async (t) => {
  const client = openWorked(t, "?panel=details&crew=crw_a&crewWork=sub_a");
  const links = await screen.findAllByRole("link", { name: /^Turn 1$/ }, { timeout: 20_000 });
  const { searchParams } = new URL(links[0]?.getAttribute("href") ?? "", "http://127.0.0.1");
  assert.deepEqual([searchParams.get("crew"), searchParams.get("crewWork")], ["crw_a", "sub_a"]);
  await waitFor(() => assert.equal(client.isFetching(), 0), { timeout: 10_000 });
});
