import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { renderApp, screen, unregisterDom } from "./app.ts";

process.env.TZ = "UTC";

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

const LONG_NAME = "wake-foreman-pr-12-check-suite-a-particularly-long-trigger-name-that-keeps-going";

const longNameTrigger = {
  triggerId: "trg_long",
  tenantId: "tnt_a",
  name: LONG_NAME,
  source: { kind: "GitHub", event: "pull_request", conditions: [{ field: "action", values: ["closed"] }] },
  personaId: "prs_a",
  model: "claude-opus-5-5",
  prompt: "Review the merged change.",
  principalId: "prn_a",
  createdAt: 1,
  updatedAt: 1,
};

let controlPlane: Server;
let root: Root;

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === "/v1/whoami") return reply(200, whoami);
    if (path === "/v1/personas") return reply(200, []);
    if (path === "/v1/connectors") return reply(200, []);
    if (path === "/v1/triggers") return reply(200, [longNameTrigger]);
    if (path === "/v1/sessions") return reply(200, []);
    if (path === "/v1/events") return reply(200, { events: [], lastEventId: 0 });
    if (path === "/v1/github-connection/repositories") return reply(200, []);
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

const apiOrigin = () => `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;

test("a long unbroken trigger name wraps inside its list row instead of stretching the table", async () => {
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers");
  const link = await screen.findByRole("link", { name: LONG_NAME }, { timeout: 10_000 });
  assert.match(link.className, /wrap-anywhere/);
  root.unmount();
});

test("the trigger form renders text inputs at 16px so focusing them does not zoom the page on a phone", async () => {
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/new");
  const name = await screen.findByLabelText<HTMLInputElement>("Name", undefined, { timeout: 10_000 });
  const model = screen.getByLabelText<HTMLInputElement>("Model");
  assert.match(name.className, /text-base/);
  assert.match(model.className, /text-base/);
  root.unmount();
});
