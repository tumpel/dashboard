import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { sessionKey } from "../src/session-list.ts";
import { renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";
import { page, withoutPrompt } from "./page.ts";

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
  cursor: hasOutput ? 1 : 0,
  finished: (answers[`/v1/turns/${turnId}`] as { state: string }).state === "Completed",
});

let controlPlane: Server;
let root: Root | undefined;
const requests: string[] = [];
const shellAndList = ["/v1/whoami", "/v1/whoami/tenants", "/v1/sessions UpdatedDescending"];
const pageRequests = () => requests.filter((path) => !shellAndList.includes(path)).sort();

before(async () => {
  controlPlane = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://127.0.0.1");
    const turnId = searchParams.get("turnId");
    const read = [pathname, turnId ?? searchParams.get("order"), turnId === null && searchParams.get("after")]
      .filter(Boolean)
      .join(" ");
    requests.push(read);
    const answer = pathname.endsWith("/transcript")
      ? transcriptOf(turnId, Number(searchParams.get("after")))
      : answers[read];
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
  const rendered = renderAppWithClient(`http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`, path);
  root = rendered.root;
  return rendered.client;
};

test("opening a session whose turn just started reads the page's six answers once, and then only its view", async () => {
  open("/t/tnt_a/sessions/ses_a");

  await screen.findByText("Prompt 20", undefined, { timeout: 20_000 });
  assert.deepEqual(pageRequests(), [
    "/v1/harnesses",
    "/v1/personas",
    "/v1/sessions/ses_a/transcript trn_20",
    "/v1/sessions/ses_a/view",
    "/v1/turns/trn_20",
    "/v1/turns/trn_20/steers CreatedAscending",
  ]);

  const opened = requests.length;
  await waitFor(() => assert.ok(requests.length > opened), { timeout: 8_000 });
  assert.deepEqual(requests.slice(opened), ["/v1/sessions/ses_a/view"]);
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
const answerTurn = (turn: { turnId: string; [field: string]: unknown }) => {
  answers[`/v1/turns/${turn.turnId}`] = turn;
  answers[`/v1/turns/${turn.turnId}/steers CreatedAscending`] = page([]);
};

test("a running turn shows above a full page of waiting and folded prompts, which cost one read each", async () => {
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
      "/v1/sessions/ses_a/turns CreatedDescending before trn_21",
      ...turnReads("trn_20"),
      "/v1/sessions/ses_a/transcript trn_20",
      ...waiting.map(({ turnId }) => `/v1/turns/${turnId}`),
    ].sort(),
  );
});

test("a session whose last prompts were folded opens at the turn that ran them", async () => {
  const folded = {
    ...turns[1],
    turnId: "trn_folded",
    prompt: "Folded prompt",
    state: "Failed",
    reason: "Cancelled",
    detail: "Folded into the turn above.",
    failedAt: "2026-12-01T12:00:00Z",
  };
  const ran = { ...turns[0], turnId: "trn_ran", prompt: "Prompt that ran", state: "Completed" };
  [folded, ran].forEach(answerTurn);
  answers["/v1/sessions/ses_a/view"] = viewOf([folded, ran, ...turns.slice(1, 19)], "before trn_2", {
    state: "Idle",
    lastTurnId: "trn_ran",
    lastTurn: withoutPrompt(ran),
  });
  open("/t/tnt_a/sessions/ses_a");

  await screen.findByText("Output of trn_ran", undefined, { timeout: 20_000 });
  await screen.findByText("Folded prompt");
  screen.getByText(/Folded into the turn above/);
  assert.deepEqual(
    pageRequests(),
    [
      "/v1/harnesses",
      "/v1/personas",
      "/v1/sessions/ses_a/view",
      ...turnReads("trn_ran"),
      "/v1/turns/trn_folded",
    ].sort(),
  );
});

test("a linked waiting turn shows its output once it starts, also after its host went silent", async () => {
  const linked = { ...turns[0], turnId: "trn_linked", prompt: "Linked prompt" };
  answerTurn({ ...linked, state: "Offered" });
  const newer = Array.from({ length: 5 }, (_, index) => ({ ...linked, turnId: `trn_new_${index}`, state: "Offered" }));
  const silent = { state: "Unknown", heardAt: "2026-12-01T12:00:00Z" };
  const viewWith = (state: object, changes?: object) =>
    viewOf([...newer, { ...linked, ...state }, ...turns.slice(1)], "before trn_1", changes);
  answers["/v1/sessions/ses_a/view"] = viewWith({ ...silent, detail: "The host is silent." }, silent);
  open("/t/tnt_a/sessions/ses_a/turns/trn_linked");
  await screen.findByText("Linked prompt", undefined, { timeout: 20_000 });

  answers["/v1/sessions/ses_a/view"] = viewWith({ state: "Offered" });
  await waitFor(() => screen.getByRole("textbox", { name: "Queue the next prompt" }), { timeout: 8_000 });
  requests.length = 0;
  answers["/v1/sessions/ses_a/view"] = viewWith({ state: "Running" });
  await waitFor(() => assert.ok(requests.includes("/v1/sessions/ses_a/transcript trn_linked")), { timeout: 8_000 });
  await screen.findByText("Output of trn_linked");
});

test("the details panel's cost counts every turn, and a refresh reads only the view again", async () => {
  const costing = (id: number) => ({
    ...turns[1],
    turnId: `trn_c${id}`,
    prompt: "Costing prompt",
    cost: { costBasis: "Billed", costMicroUsd: id * 1_000_000 },
  });
  [costing(3), costing(4)].forEach(answerTurn);
  const rest = "/v1/sessions/ses_a/turns CreatedDescending before trn_c2";
  answers[rest] = page([withoutPrompt(costing(1))]);
  answers["/v1/sessions/ses_a/view"] = viewOf([costing(3), costing(2)], "before trn_c2", {
    state: "Idle",
    lastTurnId: "trn_c3",
  });
  const client = open("/t/tnt_a/sessions/ses_a?panel=details");
  await screen.findByText("$6.00", undefined, { timeout: 20_000 });

  answers["/v1/sessions/ses_a/view"] = viewOf([costing(4), costing(3)], "before trn_c3", {
    state: "Idle",
    lastTurnId: "trn_c4",
  });
  await client.invalidateQueries({ queryKey: sessionKey("tnt_a", "ses_a") });
  await screen.findByText("$10.00", undefined, { timeout: 10_000 });
  await screen.findByText("Output of trn_c4", undefined, { timeout: 10_000 });
  assert.deepEqual(
    requests.filter((path) => path.startsWith("/v1/sessions/ses_a/turns")),
    [rest],
  );
});
