import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { fireEvent, renderApp, screen, waitFor } from "./app-dom.ts";

const offlineHost = {
  tenantId: "tnt_a",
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

let controlPlane: Server;
let stop: () => Promise<void>;
const lists: unknown[][] = [];
const requests: string[] = [];

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "DELETE") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.url === "/v1/hosts") return reply(200, lists.shift() ?? assert.fail("an unplanned host list read"));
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
  await stop();
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
});

test("removing a host after typing its name deletes it and drops it from the Hosts list", async () => {
  const hostA = { ...offlineHost, hostId: "hst_a", name: "host-a", state: "Offline" };
  const hostB = { ...offlineHost, hostId: "hst_b", name: "host-b", state: "Revoked" };
  lists.push([hostA, hostB], [hostB]);
  stop = renderApp(`http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`, "/t/tnt_a/hosts");

  fireEvent.click(await screen.findByRole("button", { name: "Remove host-a" }, { timeout: 60_000 }));
  const confirm = await screen.findByRole("button", { name: "Remove host" });
  assert.equal(confirm.hasAttribute("disabled"), true);
  fireEvent.input(screen.getByLabelText("Type host-a to confirm"), { target: { value: "host-a" } });
  fireEvent.click(confirm);

  await waitFor(
    () =>
      assert.deepEqual(
        screen.getAllByRole("link", { name: /^host-/ }).map((link) => link.textContent),
        ["host-b"],
      ),
    { timeout: 10_000 },
  );
  assert.deepEqual(
    requests.filter((request) => request.startsWith("DELETE") || request === "GET /v1/hosts"),
    ["GET /v1/hosts", "DELETE /v1/hosts/hst_a", "GET /v1/hosts"],
  );
});
