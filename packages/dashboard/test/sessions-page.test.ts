import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { focusManager } from "@tanstack/react-query";
import type { Root } from "react-dom/client";
import { notifyUpdate, renderApp, screen, unregisterDom } from "./app.ts";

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

const session = (sessionId: string, state: string, updatedAt: number) => ({
  sessionId,
  tenantId: "tnt_a",
  principalId: "prn_a",
  hostId: "hst_1",
  boxId: "box_1",
  personaId: "per_1",
  repository: "tumpel/dashboard",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "a-model",
  state,
  lastTurnId: "trn_1",
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-15T12:00:00Z",
  lastTurn: {
    turnId: "trn_1",
    tenantId: "tnt_a",
    sessionId,
    boxId: "box_1",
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

test("the sessions page pages through the whole list and shows the newest session", async (t) => {
  focusManager.setFocused(true);
  const tenantSessions = Array.from({ length: 120 }, (_, index) => `ses_${String(index).padStart(3, "0")}`);
  const listRequests: string[] = [];
  const controlPlane: Server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/whoami/tenants") return reply(200, [{ tenant: whoami.tenant, role: "Owner" }]);
    if (url.pathname === "/v1/whoami") return reply(200, whoami);
    if (url.pathname === "/v1/sessions") {
      listRequests.push(url.search);
      const limit = Number(url.searchParams.get("limit"));
      const after = url.searchParams.get("after");
      const start = after === null ? 0 : tenantSessions.indexOf(after) + 1;
      return reply(
        200,
        tenantSessions
          .slice(start, start + limit)
          .map((sessionId, index) =>
            session(sessionId, sessionId === "ses_119" ? "Stopped" : "Idle", start + index + 1),
          ),
      );
    }
    if (url.pathname === "/v1/hosts") return reply(200, []);
    if (url.pathname === "/v1/personas") return reply(200, []);
    if (url.pathname === "/v1/members") return reply(200, [whoami.principal]);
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
    focusManager.setFocused(undefined);
    await unregisterDom();
  });
  root = renderApp(apiOrigin, "/t/tnt_a/sessions", notifyUpdate);

  await screen.findByRole("link", { name: "ses_119" }, { timeout: 20_000 });
  assert.deepEqual(listRequests, ["?limit=50", "?limit=50&after=ses_049", "?limit=50&after=ses_099"]);
});
