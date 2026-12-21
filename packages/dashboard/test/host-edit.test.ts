import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";
import { page } from "./page.ts";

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
let revocations = 0;

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "POST" && request.url === "/v1/hosts/hst_a/revoke") {
      revocations += 1;
      stored = host({ ...stored, state: "Revoked", presence: "Offline", updatedAt: 6 });
      reply(200, stored);
      return;
    }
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
    if (request.url === "/v1/hosts/usage") return reply(200, page([]));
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
  await unregisterDom();
});

const factOf = (term: string): string | null | undefined =>
  screen.getByText(term, { selector: "dt" }).nextElementSibling?.textContent;

test("a host edit previews one percentage at a time, patches only it and shows the saved values", async () => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/hosts/hst_a/edit");

  const firstDisk = await screen.findByLabelText("Disk oversubscription (%)", undefined, { timeout: 60_000 });
  fireEvent.input(firstDisk, { target: { value: "150" } });
  fireEvent.input(firstDisk, { target: { value: "0100" } });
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

test("a saved host name with CRLF and LF line breaks can be confirmed and revoked", async () => {
  root.unmount();
  document.body.innerHTML = "";
  const savedName = "build runner\r\nrack 12\nrow 4";
  stored = host({ name: savedName });
  revocations = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/hosts/hst_a#revoke");

  const field = await screen.findByRole("textbox", undefined, { timeout: 60_000 });
  const confirm = screen.getByRole<HTMLButtonElement>("button", { name: "Revoke host" });
  assert.equal(confirm.disabled, true);
  fireEvent.change(field, { target: { value: "build runner\nrack 12\nrow 5" } });
  assert.equal(confirm.disabled, true);
  fireEvent.change(field, { target: { value: "build runner\nrack 12\nrow 4" } });
  assert.equal(confirm.disabled, false);
  fireEvent.click(confirm);

  await waitFor(() => {
    assert.equal(revocations, 1);
    assert.equal(screen.queryByRole("dialog"), null);
  });
});
