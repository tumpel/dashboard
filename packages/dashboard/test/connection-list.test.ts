import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { notifyUpdate, renderApp, screen, unregisterDom, waitFor, within } from "./app.ts";

const { act } = await import("react");

test("a connection in a state this dashboard does not recognise shows Unknown, keeps neutral copy, and raises the update notice", async (t) => {
  const unknownState = "StateFromANewerControlPlane";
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
  const connections = [
    { kind: "GitHub", state: "Connected", account: "owner-login" },
    { kind: "OpenRouter", state: unknownState },
  ];
  const notices: unknown[][] = [];
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/whoami") return reply(200, whoami);
    if (url.pathname === "/v1/connections") return reply(200, connections);
    if (url.pathname === "/v1/github-connection") {
      return reply(200, { tenantId: "tnt_a", app: { state: "Ready", appSlug: "example" } });
    }
    if (url.pathname === "/v1/github-connection/installations") return reply(200, []);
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
  root = renderApp(apiOrigin, "/t/tnt_a/connections", (unrecognised) => {
    notices.push(unrecognised);
    notifyUpdate(unrecognised);
  });

  const card = await screen.findByRole("region", { name: "OpenRouter" }, { timeout: 60_000 });
  within(card).getByText("Unknown");
  assert.equal(within(card).queryByText("Not connected"), null);
  assert.equal(within(card).queryByRole("link", { name: "Connect from a secret set" }), null);
  within(card).getByText("The service sent an OpenRouter state this version does not recognise.");
  await screen.findByText("This dashboard may need an update", undefined, { timeout: 10_000 });
  await screen.findByText(
    `The service sent something this version does not recognise: "${unknownState}". Reload the page; an update likely fixes it.`,
    undefined,
    { timeout: 10_000 },
  );
  await waitFor(() => assert.deepEqual(notices, [[unknownState]]), { timeout: 10_000 });
});
