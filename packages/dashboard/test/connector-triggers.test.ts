import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Root } from "react-dom/client";
import { createServer as createViteServer } from "vite";
import { page, withoutPrompt } from "./page.ts";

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
const { fireEvent, screen, waitFor, within } = await import("@testing-library/dom");
const { createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createMemoryHistory } = await import("@tanstack/react-router");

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

const persona = {
  personaId: "prs_a",
  tenantId: "tnt_a",
  name: "Scraper",
  harness: "ClaudeCode",
  secretSetId: "sst_a",
  secretSetIds: ["sst_a"],
  connectorIds: ["con_a"],
  toolIds: [],
  boxRetention: "Auto",
  sessionLifecycle: {},
  resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
  tumpelMcp: false,
  files: [],
  createdAt: 1,
  updatedAt: 1,
};

const reviewer = {
  ...persona,
  personaId: "prs_b",
  name: "Reviewer",
  connectorIds: [],
};

const connector = {
  auth: "OAuth",
  connectorId: "con_a",
  tenantId: "tnt_a",
  name: "Planner",
  url: "https://planner.example.com/mcp",
  status: { state: "Connected", connectedAt: "2026-12-01T10:00:00Z" },
  webhook: { state: "Registered", events: ["answer.posted", "scrape.requested"], updatedAt: 1 },
  createdAt: 1,
  updatedAt: 1,
};

const trigger = (fields: Record<string, unknown>) => ({
  tenantId: "tnt_a",
  personaId: "prs_a",
  model: "claude-opus-5-5",
  principalId: "prn_a",
  createdAt: 1,
  updatedAt: 1,
  ...fields,
});

const REFUSED_AT = Date.parse("2026-12-03T10:00:00Z");

const githubTrigger = trigger({
  triggerId: "trg_github",
  name: "post-merge-review",
  source: { kind: "GitHub", event: "pull_request", conditions: [{ field: "action", values: ["closed"] }] },
  prompt: "Review {{pull_request.html_url}}.",
});

let connectorTrigger = trigger({
  triggerId: "trg_connector",
  name: "scrape-on-request",
  source: {
    kind: "Connector",
    connectorId: "con_a",
    event: "scrape.requested",
    conditions: [{ field: "data.kind", values: ["holiday"] }],
    repository: "https://github.com/owner/scraper",
  },
  prompt: "Scrape {{data.url}}.",
});

let targetedTrigger = trigger({
  triggerId: "trg_targeted",
  name: "wake-on-answer",
  sessionId: "ses_a",
  source: { kind: "Connector", connectorId: "con_a", event: "answer.posted", conditions: [] },
  prompt: "Read {{data.answer}}.",
});

let controlPlane: Server;
let root: Root | undefined;
const patches: unknown[] = [];

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const url = new URL(request.url ?? "/", "http://localhost");
    const path = url.pathname;
    if (request.method === "PATCH" && path === "/v1/triggers/trg_targeted") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        const patch = JSON.parse(body);
        patches.push(patch);
        targetedTrigger = { ...targetedTrigger, ...patch, updatedAt: 2 };
        reply(200, targetedTrigger);
      });
      return;
    }
    if (request.method === "PATCH" && path === "/v1/triggers/trg_connector") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        const patch = JSON.parse(body);
        patches.push(patch);
        connectorTrigger = { ...connectorTrigger, ...patch, updatedAt: 2 };
        reply(200, connectorTrigger);
      });
      return;
    }
    if (path === "/v1/whoami") return reply(200, whoami);
    if (path === "/v1/personas") return reply(200, page([reviewer, persona]));
    if (path === "/v1/connectors") return reply(200, page([connector]));
    if (path === "/v1/triggers")
      return reply(
        200,
        page([
          { ...withoutPrompt(githubTrigger), lastRunAt: REFUSED_AT },
          { ...withoutPrompt(connectorTrigger), lastRunAt: Date.parse("2026-12-02T10:00:00Z") },
          { ...withoutPrompt(targetedTrigger), lastRunAt: undefined },
        ]),
      );
    if (path === "/v1/triggers/trg_connector") return reply(200, connectorTrigger);
    if (path === "/v1/triggers/trg_targeted") return reply(200, targetedTrigger);
    if (path === "/v1/sessions") return reply(200, page([]));
    if (path === "/v1/events") {
      const refusal = { code: "NoHostOnline", detail: "No host is online." };
      const refused = { event: "TriggerStartRefused", eventId: 1, tenantId: "tnt_a", deliveryId: "delivery", refusal };
      const kept = [
        { ...refused, triggerId: "trg_github", createdAt: REFUSED_AT },
        { ...refused, triggerId: "trg_targeted", createdAt: Date.parse("2026-12-01T10:00:00Z") },
      ];
      const events = url.searchParams.get("afterEventId") === "0" ? kept : [];
      return reply(200, { events, lastEventId: 1 });
    }
    if (path === "/v1/github-connection/repositories") return reply(200, page([]));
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
  root?.unmount();
  await new Promise((resolve) => setTimeout(resolve, 10));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await GlobalRegistrator.unregister();
});

test("the trigger list shows both sources and the form edits an untargeted connector trigger with its repository", async () => {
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/triggers"] }),
    }),
  );

  const connectorLink = await screen.findByRole("link", { name: "scrape-on-request" }, { timeout: 60_000 });
  const rowText = (name: string): string | null | undefined =>
    screen.getByRole("link", { name }).closest("tr")?.textContent;
  await waitFor(() => assert.match(rowText("scrape-on-request") ?? "", /Planner/));
  assert.match(
    rowText("scrape-on-request") ?? "",
    /scrape\.requested.*data\.kind holiday.*New session on owner\/scraper/,
  );
  assert.match(rowText("post-merge-review") ?? "", /GitHub.*pull_request.*Action closed.*New session/);
  await waitFor(() => assert.match(rowText("post-merge-review") ?? "", /RefusedNo host is online\.2026-12-03/));
  assert.match(rowText("scrape-on-request") ?? "", /2026-12-02/);
  assert.match(rowText("wake-on-answer") ?? "", /RefusedNo host is online\.2026-12-01/);

  fireEvent.click(connectorLink);
  fireEvent.click(await screen.findByRole("link", { name: "Edit" }, { timeout: 10_000 }));
  const source = await screen.findByLabelText<HTMLSelectElement>("Source", undefined, { timeout: 10_000 });
  const event = screen.getByLabelText<HTMLSelectElement>("Event");
  assert.equal(source.selectedOptions[0]?.textContent, "Planner");
  assert.deepEqual(
    [...event.options].map((option) => option.value),
    ["answer.posted", "scrape.requested"],
  );
  assert.equal(event.value, "scrape.requested");
  assert.ok(within(screen.getByLabelText("Repository").closest("div") ?? document.body).getByText("owner/scraper"));

  fireEvent.change(event, { target: { value: "answer.posted" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("link", { name: "Edit" }, { timeout: 10_000 });
  assert.deepEqual(patches, [
    {
      name: "scrape-on-request",
      source: {
        kind: "Connector",
        connectorId: "con_a",
        event: "answer.posted",
        conditions: [{ field: "data.kind", values: ["holiday"] }],
        repository: "https://github.com/owner/scraper",
      },
      personaId: "prs_a",
      model: "claude-opus-5-5",
      prompt: "Scrape {{data.url}}.",
    },
  ]);
});

test("the form edits a targeted connector trigger without a repository", async () => {
  root?.unmount();
  patches.length = 0;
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/triggers/trg_targeted/edit"] }),
    }),
  );

  const source = await screen.findByLabelText<HTMLSelectElement>("Source", undefined, { timeout: 10_000 });
  assert.equal(source.selectedOptions[0]?.textContent, "Planner");
  assert.equal(screen.queryByLabelText("Repository"), null);

  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "claude-sonnet-5-5" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("wake-on-answer saved.", undefined, { timeout: 10_000 });
  assert.deepEqual(patches, [
    {
      name: "wake-on-answer",
      source: { kind: "Connector", connectorId: "con_a", event: "answer.posted", conditions: [] },
      personaId: "prs_a",
      model: "claude-sonnet-5-5",
      prompt: "Read {{data.answer}}.",
    },
  ]);
});

test("picking a connector source lists only the personas that have the connector", async () => {
  root?.unmount();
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/triggers/new"] }),
    }),
  );

  const source = await screen.findByLabelText<HTMLSelectElement>("Source", undefined, { timeout: 10_000 });
  const persona = screen.getByLabelText<HTMLSelectElement>("Persona");
  assert.deepEqual(
    [...persona.options].map((option) => option.textContent),
    ["Reviewer", "Scraper"],
  );
  assert.equal(persona.value, "prs_b");

  fireEvent.change(source, { target: { value: "con_a" } });
  await waitFor(() =>
    assert.deepEqual(
      [...persona.options].map((option) => option.textContent),
      ["Scraper"],
    ),
  );
  assert.equal(persona.value, "prs_a");
});
