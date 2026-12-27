import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, notifyUpdate, renderApp, screen, unregisterDom } from "./app.ts";
import { page } from "./page.ts";

const { act } = await import("react");

test("choosing Rename from a connector's more-actions menu opens the rename dialog", async (t) => {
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
    endpoint: "https://api.example.com",
    caller: { kind: "Person", principalId: "prn_a" },
  };
  const connections = [{ kind: "GitHub", state: "Connected", account: "owner-login" }];
  const connector = {
    auth: "OAuth",
    connectorId: "con_a",
    tenantId: "tnt_a",
    name: "Issue tracker",
    url: "https://mcp.example.com",
    status: { state: "Connected", connectedAt: "2026-12-01T10:00:00Z" },
    webhook: { state: "Registered", events: [], updatedAt: 1 },
    createdAt: 1,
    updatedAt: 1,
  };
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/whoami") return reply(200, whoami);
    if (url.pathname === "/v1/whoami/tenants")
      return reply(
        200,
        page([
          {
            tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Free", createdAt: 1, updatedAt: 1 },
            role: "Owner",
            createdAt: 1,
            updatedAt: 1,
          },
        ]),
      );
    if (url.pathname === "/v1/connections") return reply(200, page(connections));
    if (url.pathname === "/v1/connectors") return reply(200, page([connector]));
    if (url.pathname === "/v1/personas") return reply(200, page([]));
    if (url.pathname === "/v1/events") return reply(200, { events: [], lastEventId: 0 });
    if (url.pathname === "/v1/github-connection") {
      return reply(200, { tenantId: "tnt_a", app: { state: "Ready", appSlug: "example" } });
    }
    if (url.pathname === "/v1/github-connection/installations") return reply(200, page([]));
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
  root = renderApp(apiOrigin, "/t/tnt_a/connectors", notifyUpdate);

  fireEvent.click(await screen.findByRole("button", { name: "More actions for Issue tracker" }, { timeout: 60_000 }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }, { timeout: 10_000 }));
  const dialog = await screen.findByRole("dialog", undefined, { timeout: 10_000 });
  assert.ok(dialog.textContent?.includes("Rename Issue tracker"));
});
