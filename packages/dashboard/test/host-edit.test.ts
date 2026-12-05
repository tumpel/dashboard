import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Root } from "react-dom/client";
import { createServer as createViteServer } from "vite";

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
const { createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createMemoryHistory } = await import("@tanstack/react-router");

const host = (fields: Record<string, unknown>) => ({
  hostId: "hst_a",
  tenantId: "tnt_a",
  name: "host-a",
  state: "Online",
  presence: "Online",
  heardAt: "2026-11-15T13:00:00Z",
  negotiatedChannelProtocol: 44,
  usage: {
    loadAverage: 0.5,
    memoryAvailableMib: 20_000,
    memoryBudgetMib: 36_130,
    memoryHeldMib: 34_816,
    diskBudgetMib: 394_357,
    diskHeldMib: 360_448,
  },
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
  ...fields,
});

let controlPlane: Server;
let root: Root;
let stored = host({});
const saves = [
  host({ name: "host-b", diskOversubscriptionPercent: 150, updatedAt: 3 }),
  host({ name: "host-b", memoryOversubscriptionPercent: 50, diskOversubscriptionPercent: 150, updatedAt: 4 }),
  host({ name: "host-b", memoryOversubscriptionPercent: 50, diskOversubscriptionPercent: 200, updatedAt: 5 }),
];
const patches: unknown[] = [];

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "PATCH" && request.url === "/v1/hosts/hst_a") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        patches.push(JSON.parse(body));
        stored = saves[patches.length - 1] ?? assert.fail("the editor sent more saves than the test made");
        reply(200, stored);
      });
      return;
    }
    if (request.url === "/v1/hosts/hst_a") return reply(200, stored);
    if (request.url === "/v1/hosts/usage") return reply(200, []);
    reply(404, {
      type: "about:blank",
      title: "Not found",
      status: 404,
      code: "NotFound",
      detail: "No stub.",
      fix: "None.",
    });
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
});

after(async () => {
  root.unmount();
  await new Promise((resolve) => setTimeout(resolve, 10));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await GlobalRegistrator.unregister();
});

const factOf = (term: string): string | null | undefined =>
  screen.getByText(term, { selector: "dt" }).nextElementSibling?.textContent;

test("a host edit previews one percentage at a time, patches only it and shows the saved values", async () => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => assert.deepEqual(unrecognised, []),
  );
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/hosts/hst_a/edit"] }),
    }),
  );

  const firstDisk = await screen.findByLabelText("Disk oversubscription (%)", undefined, { timeout: 60_000 });
  fireEvent.input(firstDisk, { target: { value: "150" } });
  fireEvent.input(firstDisk, { target: { value: "0100" } });
  stored = host({ diskOversubscriptionPercent: 150, updatedAt: 2 });
  window.dispatchEvent(new Event("visibilitychange"));
  await waitFor(() => assert.equal((firstDisk as HTMLInputElement).value, "150"));
  fireEvent.input(screen.getByLabelText("Name"), { target: { value: "host-b" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(await screen.findByRole("link", { name: "Edit" }, { timeout: 10_000 }));
  assert.deepEqual(patches, [{ name: "host-b" }]);

  const memory = await screen.findByLabelText("Memory oversubscription (%)", undefined, { timeout: 10_000 });
  fireEvent.input(memory, { target: { value: "50" } });
  await waitFor(() => assert.equal(factOf("Memory fits"), "9 boxes of 2 GiB or 4 of 4 GiBEstimate"));
  assert.equal(factOf("Memory budget"), "54 195 MiB36 130 MiB plus 50%");
  assert.equal(factOf("Disk fits"), "19 box disks of 32 GiBReservation estimate");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const reopen = await screen.findByRole("link", { name: "Edit" }, { timeout: 10_000 });
  assert.deepEqual(patches, [{ name: "host-b" }, { memoryOversubscriptionPercent: 50 }]);
  assert.deepEqual([factOf("Memory oversubscription"), factOf("Disk oversubscription")], ["50%", "150%"]);
  fireEvent.click(reopen);
  const disk = await screen.findByLabelText("Disk oversubscription (%)", undefined, { timeout: 10_000 });
  fireEvent.input(disk, { target: { value: "200" } });
  await waitFor(() => assert.equal(factOf("Disk fits"), "25 box disks of 32 GiBReservation estimate"));
  assert.equal(factOf("Disk budget"), "1 183 071 MiB394 357 MiB plus 200%");
  assert.equal(factOf("Memory fits"), "9 boxes of 2 GiB or 4 of 4 GiBEstimate");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("link", { name: "Edit" }, { timeout: 10_000 });
  assert.deepEqual(patches, [
    { name: "host-b" },
    { memoryOversubscriptionPercent: 50 },
    { diskOversubscriptionPercent: 200 },
  ]);
  assert.deepEqual([factOf("Memory oversubscription"), factOf("Disk oversubscription")], ["50%", "200%"]);
});
