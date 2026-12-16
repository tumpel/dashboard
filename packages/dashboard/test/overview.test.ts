import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { patchSessionLists } from "../src/session-list-queries.ts";
import { renderAppWithClient, screen, unregisterDom } from "./app.ts";

const { act } = await import("react");

const whoami = {
  tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Free", createdAt: 1, updatedAt: 1 },
  principal: {
    principalId: "prn_a",
    tenantId: "tnt_a",
    email: "user@example.com",
    role: "Owner",
    createdAt: 1,
    updatedAt: 1,
  },
};

const host = {
  hostId: "hst_a",
  tenantId: "tnt_a",
  name: "host-a",
  state: "Online",
  presence: "Offline",
  health: "Healthy",
  reportedHealth: "Healthy",
  architecture: "Amd64",
  cpuCount: 4,
  memoryBytes: 8 * 1024 ** 3,
  publicKey: "key",
  supervisorVersion: "0.9.2",
  labels: [],
  memoryOversubscriptionPercent: 25,
  diskOversubscriptionPercent: 100,
  supervisorUpdateStep: { state: "NotReported" },
  supervisorUpdateFailure: { state: "NotReported" },
  channelProtocol: { state: "NotReported" },
  guestProtocol: { state: "NotReported" },
  createdAt: 1,
  updatedAt: 1,
};

const queuedSession = (sessionId: string, updatedAt: number) => ({
  sessionId,
  tenantId: "tnt_a",
  principalId: "prn_a",
  hostId: "hst_a",
  boxId: `box_${sessionId}`,
  personaId: "prs_a",
  repository: "tumpel/dashboard",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "a-model",
  state: "Queued",
  lastTurnId: `trn_${sessionId}`,
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-01T12:00:00Z",
  lastTurn: {
    turnId: `trn_${sessionId}`,
    tenantId: "tnt_a",
    sessionId,
    boxId: `box_${sessionId}`,
    prompt: "Fix the bug.",
    lineCount: 3,
    state: "Completed",
    createdAt: 1,
    updatedAt: 2,
  },
  boxRetention: "Auto",
  createdAt: 1,
  updatedAt,
});

test("the overview keeps the load-more paging when every loaded session leaves the list", async (t) => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const ids = Array.from({ length: 50 }, (_, index) => `ses_${String(index).padStart(3, "0")}`);
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/whoami") return reply(200, whoami);
    if (url.pathname === "/v1/github-connection/installations") return reply(200, []);
    if (url.pathname === "/v1/hosts") return reply(200, [host]);
    if (url.pathname === "/v1/hosts/usage") return reply(200, []);
    if (url.pathname === "/v1/oauth-grants") return reply(200, []);
    if (url.pathname === "/v1/personas") return reply(200, []);
    if (url.pathname === "/v1/secret-sets") return reply(200, []);
    if (url.pathname === "/v1/harnesses") return reply(200, []);
    if (url.pathname === "/v1/metrics") return reply(200, { metrics: [] });
    if (url.pathname === "/v1/sessions")
      return reply(
        200,
        ids.map((id, index) => queuedSession(id, index + 1)),
      );
    return reply(404, {
      type: "about:blank",
      title: "Not found",
      status: 404,
      code: "NotFound",
      detail: "No stub.",
      fix: "None.",
    });
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const { root, client } = renderAppWithClient(apiOrigin, "/t/tnt_a/overview", (unrecognised) =>
    assert.deepEqual(unrecognised, []),
  );
  t.after(async () => {
    await act(async () => root.unmount());
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
    await unregisterDom();
  });

  await screen.findByRole("button", { name: "Load more" }, { timeout: 60_000 });
  await act(async () => {
    for (const id of ids) patchSessionLists(client, "tnt_a", id, null);
  });
  await screen.findByRole("button", { name: "Load more" }, { timeout: 10_000 });
  assert.equal(screen.queryByText("No sessions yet."), null);
});
