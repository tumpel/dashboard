import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { notifyUpdate, renderApp, screen, unregisterDom, waitFor, within } from "./app.ts";
import { page } from "./page.ts";

const { act } = await import("react");

test("a host in a state this dashboard does not recognise shows Unknown, not Enrolled, and raises the update notice", async (t) => {
  const unknownState = "StateFromANewerControlPlane";
  const futureHost = {
    hostId: "hst_a",
    tenantId: "tnt_a",
    name: "host-a",
    state: unknownState,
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
  const notices: unknown[][] = [];
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/hosts") return reply(200, page([futureHost]));
    if (url.pathname === "/v1/hosts/usage") return reply(200, page([]));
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
  root = renderApp(apiOrigin, "/t/tnt_a/hosts", (unrecognised) => {
    notices.push(unrecognised);
    notifyUpdate(unrecognised);
  });

  const link = await screen.findByRole("link", { name: "host-a" }, { timeout: 60_000 });
  const row = link.closest("tr");
  if (row === null) assert.fail("expected a host row");
  within(row).getByText("Unknown");
  assert.equal(within(row).queryByText("Enrolled"), null);
  await screen.findByText("This dashboard may need an update", undefined, { timeout: 10_000 });
  await screen.findByText(
    `The service sent something this version does not recognise: "${unknownState}". Reload the page; an update likely fixes it.`,
    undefined,
    { timeout: 10_000 },
  );
  await waitFor(() => assert.deepEqual(notices, [[unknownState]]), { timeout: 10_000 });
});
