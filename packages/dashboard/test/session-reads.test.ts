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
  "/v1/sessions": page([session]),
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
  "/v1/turns/trn_20/steers": page([]),
  "/v1/sessions/ses_a/transcript": {
    form: "Compact",
    sessionId: "ses_a",
    sessionState: "Running",
    turns: [],
    cursor: 0,
    finished: false,
  },
};

let controlPlane: Server;
let root: Root | undefined;
const requests: string[] = [];
const shellAndList = ["/v1/whoami", "/v1/whoami/tenants", "/v1/sessions"];
const pageRequests = () => requests.filter((path) => !shellAndList.includes(path)).sort();

before(async () => {
  controlPlane = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(pathname.endsWith("/transcript") ? `${pathname} ${searchParams.get("turnId")}` : pathname);
    const answer = answers[pathname];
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

test("opening a session of many turns reads the page's six answers once, and then only its view", async () => {
  open("/t/tnt_a/sessions/ses_a");

  await screen.findByText("Prompt 20", undefined, { timeout: 20_000 });
  assert.deepEqual(pageRequests(), [
    "/v1/harnesses",
    "/v1/personas",
    "/v1/sessions/ses_a/transcript trn_20",
    "/v1/sessions/ses_a/view",
    "/v1/turns/trn_20",
    "/v1/turns/trn_20/steers",
  ]);

  const opened = requests.length;
  await waitFor(() => assert.ok(requests.length > opened), { timeout: 8_000 });
  assert.deepEqual(requests.slice(opened), ["/v1/sessions/ses_a/view"]);
});

test("a running turn shows above the prompt that waits behind it, which costs one read until it starts", async () => {
  const waiting = { ...turns[0], turnId: "trn_21", prompt: "Prompt 21", state: "Offered" };
  const view = answers["/v1/sessions/ses_a/view"] as object;
  const viewOf = (newest: object) => ({
    ...view,
    turns: { items: [newest, ...turns.slice(0, 19)].map(withoutPrompt), nextCursor: "before trn_2" },
  });
  answers["/v1/turns/trn_21"] = waiting;
  answers["/v1/turns/trn_21/steers"] = page([]);
  answers["/v1/sessions/ses_a/view"] = viewOf(waiting);
  open("/t/tnt_a/sessions/ses_a");

  await screen.findByText("Prompt 20", undefined, { timeout: 20_000 });
  await screen.findByText("Prompt 21");
  assert.deepEqual(pageRequests(), [
    "/v1/harnesses",
    "/v1/personas",
    "/v1/sessions/ses_a/transcript trn_20",
    "/v1/sessions/ses_a/view",
    "/v1/turns/trn_20",
    "/v1/turns/trn_20/steers",
    "/v1/turns/trn_21",
  ]);

  answers["/v1/sessions/ses_a/view"] = viewOf({ ...waiting, state: "Running" });
  await waitFor(() => assert.ok(requests.includes("/v1/sessions/ses_a/transcript trn_21")), { timeout: 8_000 });
  screen.getByText("Prompt 21");
});

test("the details panel's cost counts every turn, and a refresh reads only the view again", async () => {
  const costing = (id: number) => ({
    ...withoutPrompt(turns[1] ?? {}),
    turnId: `trn_c${id}`,
    cost: { costBasis: "Billed", costMicroUsd: id * 1_000_000 },
  });
  const view = answers["/v1/sessions/ses_a/view"] as object;
  answers["/v1/turns/trn_c3"] = { ...costing(3), prompt: "Costing prompt" };
  answers["/v1/turns/trn_c3/steers"] = page([]);
  answers["/v1/sessions/ses_a/turns"] = page([costing(1)]);
  answers["/v1/sessions/ses_a/view"] = {
    ...view,
    session: { ...session, state: "Idle" },
    turns: { items: [costing(3), costing(2)], nextCursor: "before trn_c2" },
  };
  const client = open("/t/tnt_a/sessions/ses_a?panel=details");
  await screen.findByText("$6.00", undefined, { timeout: 20_000 });

  answers["/v1/turns/trn_c4"] = { ...costing(4), prompt: "Costing prompt" };
  answers["/v1/turns/trn_c4/steers"] = page([]);
  answers["/v1/sessions/ses_a/view"] = {
    ...view,
    session: { ...session, state: "Idle" },
    turns: { items: [costing(4), costing(3)], nextCursor: "before trn_c3" },
  };
  await client.invalidateQueries({ queryKey: sessionKey("tnt_a", "ses_a") });
  await screen.findByText("$10.00", undefined, { timeout: 10_000 });
  assert.equal(requests.filter((path) => path === "/v1/sessions/ses_a/turns").length, 1);
});
