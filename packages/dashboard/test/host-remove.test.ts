import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { createServer as createViteServer } from "vite";
import { page } from "./page.ts";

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
await vite.close();
Object.assign(globalThis, domTimers);
const { fireEvent, screen, waitFor } = await import("@testing-library/dom");
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createMemoryHistory } = await import("@tanstack/react-router");

const offlineHost = (hostId: string, name: string, state: string) => ({
  hostId,
  tenantId: "tnt_a",
  name,
  state,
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
});

test("removing a host after the confirm step deletes it and drops it from the Hosts list", async (t) => {
  const hostA = offlineHost("hst_a", "host-a", "Offline");
  const hostB = offlineHost("hst_b", "host-b", "Revoked");
  const plan: Record<string, { status: number; body?: unknown }[]> = {
    "GET /v1/hosts?order=NameAscending&limit=25&withTotal=true": [
      { status: 200, body: page([hostA, hostB]) },
      { status: 200, body: page([hostB]) },
    ],
    "GET /v1/hosts/usage": [
      { status: 200, body: page([]) },
      { status: 200, body: page([]) },
    ],
    "DELETE /v1/hosts/hst_a": [{ status: 204 }],
  };
  const requests: string[] = [];
  const planned = Object.values(plan).flat().length;
  let written = 0;
  let answered: () => void = () => assert.fail("the plan settled before the server started");
  const allAnswered = new Promise<void>((resolve) => {
    answered = resolve;
  });
  const controlPlane: Server = createHttpServer((request, response) => {
    const route = `${request.method} ${request.url}`;
    requests.push(route);
    const answer = plan[route]?.shift();
    if (answer === undefined) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ code: "NotFound", detail: route }));
      return;
    }
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(answer.body === undefined ? undefined : JSON.stringify(answer.body), () => {
      written += 1;
      if (written === planned) answered();
    });
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => assert.deepEqual(unrecognised, []),
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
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

  fireEvent.click(await screen.findByRole("button", { name: "Remove host-a" }, { timeout: 60_000 }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove host" }));
  await waitFor(
    () => {
      assert.deepEqual(
        screen.getAllByRole("link", { name: /^host-/ }).map((link) => link.textContent),
        ["host-b"],
      );
      assert.equal(requests.filter((request) => request === "GET /v1/hosts/usage").length, 2);
    },
    { timeout: 10_000 },
  );
  await allAnswered;
  assert.deepEqual(
    Object.keys(plan).map((route) => requests.filter((request) => request === route).length),
    [2, 2, 1],
  );
});
