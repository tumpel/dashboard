import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Root } from "react-dom/client";
import { createServer as createViteServer } from "vite";

type AppShellModule = typeof import("../src/shell/app-shell.tsx");

const nodeNetwork = {
  fetch,
  Request,
  Response,
  Headers,
  AbortController,
  AbortSignal,
  Blob,
  FormData,
  ReadableStream,
  WritableStream,
  TransformStream,
};
const nodeTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
GlobalRegistrator.register({ url: "http://localhost/" });
const domTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
Object.assign(globalThis, nodeNetwork, nodeTimers);
const vite = await createViteServer({
  root: join(import.meta.dirname, ".."),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  ssr: { noExternal: [/^@tanstack\//], resolve: { conditions: ["tumpel-source", "browser", "development"] } },
});
const { App } = (await vite.ssrLoadModule("/src/app.tsx")) as typeof import("../src/app.tsx");
const { createHttpApi } = (await vite.ssrLoadModule("/src/api/http.ts")) as typeof import("../src/api/http.ts");
const { notifyUpdate } = (await vite.ssrLoadModule("/src/shell/app-shell.tsx")) as AppShellModule;
await vite.close();
Object.assign(globalThis, domTimers);
const { screen, waitFor, within } = await import("@testing-library/dom");
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createMemoryHistory } = await import("@tanstack/react-router");

const futureHost = {
  hostId: "hst_a",
  tenantId: "tnt_a",
  name: "host-a",
  state: "StateFromANewerControlPlane",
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

test("a host in a state this dashboard does not recognise shows Unknown, not Enrolled, and raises the update notice", async (t) => {
  const notices: unknown[][] = [];
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/hosts") return reply(200, [futureHost]);
    if (url.pathname === "/v1/hosts/usage") return reply(200, []);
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
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => {
      notices.push(unrecognised);
      notifyUpdate(unrecognised);
    },
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root: Root = createRoot(container);
  root.render(
    createElement(App, {
      ports: {
        apiFor: () => api,
        apiOrigin,
        auth: {
          signIn: () => assert.fail("signIn"),
          finishSignIn: () => assert.fail("finishSignIn"),
          signedInTenants: () => [{ tenantId: "tnt_a", tenantName: "Tenant", email: "user@example.com" }],
          signOut: async () => null,
        },
        reportIssueUrl: "https://example.com/issues",
        now: Date.now,
      },
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/hosts"] }),
    }),
  );
  t.after(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await act(async () => root.unmount());
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
    await GlobalRegistrator.unregister();
  });

  const link = await screen.findByRole("link", { name: "host-a" }, { timeout: 60_000 });
  const row = link.closest("tr");
  if (row === null) assert.fail("expected a host row");
  within(row).getByText("Unknown");
  assert.equal(within(row).queryByText("Enrolled"), null);
  await screen.findByText("This dashboard may need an update", undefined, { timeout: 10_000 });
  await screen.findByText(
    'The service sent something this version does not recognise: "StateFromANewerControlPlane". Reload the page; an update likely fixes it.',
    undefined,
    { timeout: 10_000 },
  );
  await waitFor(() => assert.deepEqual(notices, [["StateFromANewerControlPlane"]]), { timeout: 10_000 });
});
