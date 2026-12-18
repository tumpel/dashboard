import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom } from "./app.ts";

const { act } = await import("react");

const OLDEST = Date.parse("2026-11-01T00:00:00Z");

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

const persona = {
  personaId: "prs_a",
  tenantId: "tnt_a",
  name: "Reviewer",
  harness: "ClaudeCode",
  secretSetId: "sst_a",
  secretSetIds: ["sst_a"],
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  tumpelMcp: false,
  files: [],
  createdAt: 1,
  updatedAt: 1,
};

const principal = {
  principalId: "prn_a",
  tenantId: "tnt_a",
  email: "user@example.com",
  role: "Owner",
  createdAt: 1,
  updatedAt: 1,
};

const session = (index: number) => {
  const sessionId = `ses_${String(index).padStart(3, "0")}`;
  const createdAt = OLDEST + index * 60_000;
  const name = `old ${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + (index % 26))}`;
  return {
    sessionId,
    name,
    tenantId: "tnt_a",
    principalId: "prn_a",
    hostId: "hst_a",
    boxId: `box_${sessionId}`,
    personaId: "prs_a",
    repository: "https://github.com/owner/repo-name",
    origin: { kind: "Prompt" },
    startedBy: { kind: "Person", principalId: "prn_a" },
    tags: [],
    harness: "ClaudeCode",
    harnessVersion: "2.1.4",
    model: "claude-opus-5-5",
    state: "Archived",
    lastTurnId: `trn_${sessionId}`,
    lastTurnState: "Completed",
    lastTurnAt: "2026-12-01T12:00:00Z",
    lastTurn: {
      turnId: `trn_${sessionId}`,
      tenantId: "tnt_a",
      sessionId,
      boxId: `box_${sessionId}`,
      prompt: "Fix the bug.",
      state: "Completed",
      lineCount: 1,
      createdAt: 1,
      updatedAt: 2,
    },
    boxRetention: "Auto",
    createdAt,
    updatedAt: createdAt,
  };
};

test("the sessions screen loads one page at a time and fetches the next page only when Load more is clicked", async (t) => {
  const all = Array.from({ length: 51 }, (_, index) => session(index));
  const requests: string[] = [];
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/sessions") {
      requests.push(url.pathname + url.search);
      const after = url.searchParams.get("after");
      const limit = Number(url.searchParams.get("limit"));
      const start = after === null ? 0 : all.findIndex((row) => row.sessionId === after) + 1;
      return reply(200, all.slice(start, start + limit));
    }
    if (url.pathname === "/v1/hosts") return reply(200, [host]);
    if (url.pathname === "/v1/personas") return reply(200, [persona]);
    if (url.pathname === "/v1/members") return reply(200, [principal]);
    if (url.pathname === "/v1/triggers") return reply(200, []);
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
  let root: Root | undefined;
  t.after(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await act(async () => root?.unmount());
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
    await unregisterDom();
  });
  root = renderApp(apiOrigin, "/t/tnt_a/sessions");

  await screen.findByText("50 sessions", undefined, { timeout: 60_000 });
  const loadMore = screen.getByText("Load more", { selector: "button" });
  assert.deepEqual(requests, ["/v1/sessions?limit=50"]);
  assert.equal(screen.queryByText("old by", { selector: "a" }), null);

  fireEvent.click(loadMore);
  await screen.findByText("old by", { selector: "a" }, { timeout: 10_000 });
  assert.deepEqual(requests, ["/v1/sessions?limit=50", "/v1/sessions?limit=50&after=ses_049"]);
  assert.equal(screen.queryByText("Load more", { selector: "button" }), null);
});
