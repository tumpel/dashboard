import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { focusManager } from "@tanstack/react-query";
import type { Root } from "react-dom/client";
import { notifyUpdate, renderApp, screen, unregisterDom, waitFor } from "./app.ts";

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

const tenantSessions = Array.from({ length: 120 }, (_, index) => `ses_${String(index).padStart(3, "0")}`);

const startServer = async (t: TestContext) => {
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
      const states = url.searchParams.getAll("state");
      const order = url.searchParams.get("order");
      const ordered = order === "NewestFirst" ? [...tenantSessions].reverse() : tenantSessions;
      const start = after === null ? 0 : ordered.indexOf(after) + 1;
      const rows = ordered
        .slice(start, start + limit)
        .filter((sessionId) => states.length === 0 || states.includes(sessionId === "ses_119" || sessionId === "ses_000" ? "Stopped" : "Idle"))
        .map((sessionId, index) =>
          session(sessionId, sessionId === "ses_119" || sessionId === "ses_000" ? "Stopped" : "Idle", start + index + 1),
        );
      return reply(200, rows);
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
  t.after(() => new Promise<void>((resolve) => controlPlane.close(() => resolve())));
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  return { apiOrigin, listRequests, controlPlane };
};

const paramsOf = (search: string): string[] =>
  [...new URLSearchParams(search).entries()].map(([key, value]) => `${key}=${value}`).sort();

test("the sessions page asks the API for newest first and pages through every page", async (t) => {
  focusManager.setFocused(true);
  const { apiOrigin, listRequests, controlPlane } = await startServer(t);
  let root: Root | undefined;
  t.after(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await act(async () => root?.unmount());
    controlPlane.closeAllConnections();
    focusManager.setFocused(undefined);
    await unregisterDom();
  });
  root = renderApp(apiOrigin, "/t/tnt_a/sessions", notifyUpdate);

  await screen.findByRole("link", { name: "ses_119" }, { timeout: 20_000 });
  await waitFor(
    () =>
      assert.deepEqual(listRequests.map(paramsOf), [
        ["limit=50", "order=NewestFirst"],
        ["after=ses_070", "limit=50", "order=NewestFirst"],
        ["after=ses_020", "limit=50", "order=NewestFirst"],
      ]),
    { timeout: 20_000 },
  );
});

test("the sessions page sends the state filter to the API instead of filtering the loaded slice", async (t) => {
  focusManager.setFocused(true);
  const { apiOrigin, listRequests, controlPlane } = await startServer(t);
  let root: Root | undefined;
  t.after(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await act(async () => root?.unmount());
    controlPlane.closeAllConnections();
    focusManager.setFocused(undefined);
    await unregisterDom();
  });
  root = renderApp(apiOrigin, "/t/tnt_a/sessions?state=Stopped", notifyUpdate);

  await screen.findByRole("link", { name: "ses_119" }, { timeout: 20_000 });
  assert.deepEqual(listRequests.map(paramsOf), [["limit=50", "order=NewestFirst", "state=Stopped"]]);
  assert.equal(screen.queryByRole("link", { name: "ses_001" }), null);
});
