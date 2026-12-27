import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";

let controlPlane: Server;
let root: Root;
let role = "Owner";
let puts: unknown[] = [];
let putStatus = 200;
let holdGets = false;
const heldGets: (() => void)[] = [];

const whoami = () => ({
  tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Free", createdAt: 1, updatedAt: 1 },
  principal: {
    principalId: "prn_a",
    tenantId: "tnt_a",
    email: "user@example.com",
    role,
    createdAt: 1,
    updatedAt: 1,
  },
  endpoint: "https://api.example.com",
  caller: { kind: "Person", principalId: "prn_a" },
});

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.url === "/v1/whoami") return reply(200, whoami());
    if (request.url === "/v1/session-lifecycle" && request.method === "GET") {
      const read = () =>
        reply(200, {
          timeouts: { idleSeconds: 600, stoppedSeconds: 86_400 },
          resolved: { idleSeconds: 600, suspendedSeconds: 300, stoppedSeconds: 86_400 },
        });
      if (!holdGets) return read();
      heldGets.push(read);
      return;
    }
    if (request.url === "/v1/session-lifecycle" && request.method === "PUT") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        const timeouts: { idleSeconds?: number; suspendedSeconds?: number; stoppedSeconds?: number } = JSON.parse(body);
        puts.push(timeouts);
        if (putStatus === 401) {
          return reply(401, {
            type: "about:blank",
            title: "Not signed in",
            status: 401,
            code: "SignedOut",
            detail: "this device or access token is missing, unknown, expired or revoked",
            fix: "Sign the dashboard in again",
          });
        }
        reply(200, {
          timeouts,
          resolved: {
            idleSeconds: timeouts.idleSeconds ?? 300,
            suspendedSeconds: timeouts.suspendedSeconds ?? 300,
            stoppedSeconds: timeouts.stoppedSeconds ?? 300,
          },
        });
      });
      return;
    }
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
  await new Promise((resolve) => setImmediate(resolve));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

test("a Member reads the resolved lifecycle times and cannot edit them", async () => {
  role = "Member";
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/settings");

  await screen.findByText("600 seconds (10 minutes)");
  screen.getByText("300 seconds (5 minutes)");
  screen.getByText("86400 seconds (1 day)");
  await screen.findByText("Only an Owner changes these times.");
  assert.equal(screen.getByRole<HTMLButtonElement>("button", { name: "Edit" }).disabled, true);
  root.unmount();
});

test("an Owner who sets idle to 900 seconds sends 900 idle seconds and keeps the stored stopped time", async () => {
  role = "Owner";
  puts = [];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/settings");

  const edit = await screen.findByRole<HTMLButtonElement>("button", { name: "Edit" });
  await waitFor(() => assert.equal(edit.disabled, false));
  fireEvent.click(edit);
  const field = await screen.findByLabelText("Idle to suspended (seconds)");
  fireEvent.change(field, { target: { value: "900" } });
  fireEvent.focusOut(field);
  await waitFor(() => assert.deepEqual(puts, [{ idleSeconds: 900, stoppedSeconds: 86_400 }]));
  await screen.findByText("900 seconds (15 minutes)");
  root.unmount();
});

test("an invalid idle draft stays local while a valid stopped change sends the stored idle time", async () => {
  role = "Owner";
  puts = [];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/settings");

  const edit = await screen.findByRole<HTMLButtonElement>("button", { name: "Edit" });
  await waitFor(() => assert.equal(edit.disabled, false));
  fireEvent.click(edit);
  const idle = await screen.findByLabelText("Idle to suspended (seconds)");
  fireEvent.change(idle, { target: { value: "soon" } });
  fireEvent.focusOut(idle);
  const stopped = screen.getByLabelText("Stopped to archived (seconds)");
  fireEvent.change(stopped, { target: { value: "7200" } });
  fireEvent.focusOut(stopped);
  await waitFor(() => assert.deepEqual(puts, [{ idleSeconds: 600, stoppedSeconds: 7200 }]));
  assert.equal((idle as HTMLInputElement).value, "soon");
  root.unmount();
});

test("a read that started before a save and lands after it leaves the next save on the saved idle time", async () => {
  role = "Owner";
  puts = [];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/settings");
  root = rendered.root;

  const edit = await screen.findByRole<HTMLButtonElement>("button", { name: "Edit" });
  await waitFor(() => assert.equal(edit.disabled, false));
  fireEvent.click(edit);
  holdGets = true;
  void rendered.client.refetchQueries({ queryKey: ["tnt_a", "sessionLifecycle"] });
  await waitFor(() => assert.equal(heldGets.length, 1));
  const idle = await screen.findByLabelText("Idle to suspended (seconds)");
  fireEvent.change(idle, { target: { value: "900" } });
  fireEvent.focusOut(idle);
  await waitFor(() => assert.deepEqual(puts, [{ idleSeconds: 900, stoppedSeconds: 86_400 }]));
  await waitFor(() => assert.equal(rendered.client.isMutating(), 0));
  holdGets = false;
  for (const read of heldGets.splice(0)) read();
  await waitFor(() => assert.equal(rendered.client.isFetching({ queryKey: ["tnt_a", "sessionLifecycle"] }), 0));
  const stopped = screen.getByLabelText("Stopped to archived (seconds)");
  fireEvent.change(stopped, { target: { value: "7200" } });
  fireEvent.focusOut(stopped);
  await waitFor(() =>
    assert.deepEqual(puts, [
      { idleSeconds: 900, stoppedSeconds: 86_400 },
      { idleSeconds: 900, stoppedSeconds: 7200 },
    ]),
  );
  root.unmount();
});

test("an Owner whose sign-in expired sees the sign-in prompt when a save gets 401", async () => {
  role = "Owner";
  puts = [];
  putStatus = 401;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/settings");

  const edit = await screen.findByRole<HTMLButtonElement>("button", { name: "Edit" });
  await waitFor(() => assert.equal(edit.disabled, false));
  fireEvent.click(edit);
  const idle = await screen.findByLabelText("Idle to suspended (seconds)");
  fireEvent.change(idle, { target: { value: "900" } });
  fireEvent.focusOut(idle);
  await screen.findByText("You are signed out");
  putStatus = 200;
  root.unmount();
});
