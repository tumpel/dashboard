import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { renderApp, screen, unregisterDom, waitFor } from "./app.ts";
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

test("opening a session of many turns reads the page's six answers once, and then only its view", async (t) => {
  const requests: string[] = [];
  const controlPlane: Server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(pathname);
    const answer = answers[pathname];
    response.writeHead(answer === undefined ? 404 : 200, { "content-type": "application/json" });
    response.end(JSON.stringify(answer ?? {}));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  let root: Root | undefined;
  t.after(async () => {
    root?.unmount();
    await new Promise((resolve) => setTimeout(resolve, 10));
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
    await unregisterDom();
  });
  root = renderApp(`http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`, "/t/tnt_a/sessions/ses_a");

  await screen.findByText("Prompt 20", undefined, { timeout: 20_000 });
  const shellAndList = ["/v1/whoami", "/v1/whoami/tenants", "/v1/sessions"];
  assert.deepEqual(requests.filter((path) => !shellAndList.includes(path)).sort(), [
    "/v1/harnesses",
    "/v1/personas",
    "/v1/sessions/ses_a/transcript",
    "/v1/sessions/ses_a/view",
    "/v1/turns/trn_20",
    "/v1/turns/trn_20/steers",
  ]);

  const opened = requests.length;
  await waitFor(() => assert.ok(requests.length > opened), { timeout: 8_000 });
  assert.deepEqual(requests.slice(opened), ["/v1/sessions/ses_a/view"]);
});
