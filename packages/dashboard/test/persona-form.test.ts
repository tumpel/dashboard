import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";
import { page } from "./page.ts";

const persona = {
  personaId: "prs_a",
  tenantId: "tnt_a",
  name: "Reviewer",
  harness: "ClaudeCode",
  secretSetId: "sst_a",
  secretSetIds: ["sst_a", "sst_b"],
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  sessionLifecycle: {},
  resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
  tumpelMcp: false,
  boxMemoryMib: 4096,
  boxDiskMib: 1024,
  files: [],
  createdAt: 1,
  updatedAt: 1,
};

const limited = {
  ...persona,
  personaId: "prs_b",
  name: "Foreman",
  sessionLifecycle: { suspendedSeconds: 120 },
  resolvedSessionLifecycle: { idleSeconds: 600, suspendedSeconds: 120, stoppedSeconds: 300 },
};
const personas: Record<string, typeof persona> = { "/v1/personas/prs_a": persona, "/v1/personas/prs_b": limited };

const claudeCode = {
  harness: "ClaudeCode",
  harnessVersion: "2.1.0",
  credentialChoice: "CatalogOrder",
  credentials: [
    {
      provider: "Anthropic",
      kind: "ApiKey",
      variable: "ANTHROPIC_API_KEY",
      fixed: [],
      arguments: [],
      costBasis: "Billed",
      modelSupport: { kind: "ProviderChecked" },
    },
  ],
  personaFilePaths: [],
  installRecipe: { kind: "Npm", package: "@anthropic-ai/claude-code", packageVersion: "2.1.0" },
  compactTranscript: false,
  goals: false,
};

const secretSet = (secretSetId: string, keyName: string) => ({
  secretSetId,
  tenantId: "tnt_a",
  name: secretSetId,
  keys: [{ kind: "ApiKey", name: keyName, provider: "Anthropic", updatedAt: 1 }],
  createdAt: 1,
  updatedAt: 1,
});
const variables = {
  ...secretSet("sst_d", ""),
  keys: [{ kind: "Variable", name: "GH_TOKEN", updatedAt: 1 }],
};
const secretSets = [secretSet("sst_a", "KEY_A"), secretSet("sst_c", "KEY_C"), variables];

let controlPlane: Server;
let root: Root;
let puts: unknown[] = [];
let patches: unknown[] = [];
let answerPatch: (() => Promise<{ status: number }>) | null = null;
let reads = 0;

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const stored = personas[request.url ?? ""];
    if (request.method === "PUT" && stored !== undefined) {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        puts.push(JSON.parse(body));
        reply(200, stored);
      });
      return;
    }
    if (request.method === "PATCH" && stored !== undefined) {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", async () => {
        const patch = JSON.parse(body);
        patches.push(patch);
        const { status } = (await answerPatch?.()) ?? { status: 200 };
        if (status !== 200) {
          return reply(status, {
            type: "about:blank",
            code: "Conflict",
            title: "Sets overlap",
            status,
            detail: "Both hold one.",
            fix: "Pick.",
          });
        }
        reply(200, { ...stored, ...patch, updatedAt: 2 });
      });
      return;
    }
    if (stored !== undefined) {
      reads += 1;
      return reply(200, stored);
    }
    if (request.url === "/v1/session-lifecycle") {
      return reply(200, {
        timeouts: { idleSeconds: 600 },
        resolved: { idleSeconds: 600, suspendedSeconds: 300, stoppedSeconds: 300 },
      });
    }
    if (request.url === "/v1/harnesses") return reply(200, page([claudeCode]));
    if (request.url === "/v1/secret-sets") return reply(200, page(secretSets));
    if (request.url === "/v1/connectors") return reply(200, page([]));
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

test("saving a persona keeps its secret sets, 4096 MiB box memory and 1024 MiB box disk, and omits the lifecycle times it did not touch", async () => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/personas/prs_a");

  fireEvent.click(await screen.findByRole("button", { name: "Save" }, { timeout: 60_000 }));
  await screen.findByText("Reviewer saved.");
  await waitFor(() => assert.equal(reads, 2));
  assert.deepEqual(puts, [
    {
      name: "Reviewer",
      connectorIds: [],
      files: [],
      tumpelMcp: false,
      boxMemoryMib: 4096,
      boxDiskMib: 1024,
    },
  ]);
  root.unmount();
});

test("the persona form shows the tenant's idle time as placeholder and sends 30 idle seconds once entered", async () => {
  puts = [];
  reads = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/personas/prs_a");

  const field = await screen.findByLabelText("Idle to suspended (seconds)");
  assert.equal((field as HTMLInputElement).placeholder, "600");
  assert.equal((field as HTMLInputElement).value, "");
  fireEvent.change(field, { target: { value: "30" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("Reviewer saved.");
  await waitFor(() => assert.equal(reads, 2));
  assert.deepEqual(puts, [
    {
      name: "Reviewer",
      connectorIds: [],
      files: [],
      sessionLifecycle: { idleSeconds: 30 },
      tumpelMcp: false,
      boxMemoryMib: 4096,
      boxDiskMib: 1024,
    },
  ]);
  root.unmount();
});

test("clearing a stored 120 suspended seconds sends no lifecycle times, and a bad entry blocks the save", async () => {
  puts = [];
  reads = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/personas/prs_b");

  const field = await screen.findByLabelText("Suspended to stopped (seconds)");
  assert.equal((field as HTMLInputElement).value, "120");
  fireEvent.change(field, { target: { value: "soon" } });
  assert.equal((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled, true);
  fireEvent.change(field, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("Foreman saved.");
  await waitFor(() => assert.equal(reads, 2));
  assert.deepEqual(puts, [
    {
      name: "Foreman",
      connectorIds: [],
      files: [],
      sessionLifecycle: {},
      tumpelMcp: false,
      boxMemoryMib: 4096,
      boxDiskMib: 1024,
    },
  ]);
  root.unmount();
});

test("ticking a set swaps the one it replaces, keeps a set the page did not load, and keeps typed text", async () => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const app = renderAppWithClient(apiOrigin, "/t/tnt_a/personas/prs_a");
  root = app.root;

  const name = (await screen.findByLabelText("Name")) as HTMLInputElement;
  fireEvent.change(name, { target: { value: "Typed" } });
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(await screen.findByText("sst_c", { selector: "label *" }));
  await waitFor(() => assert.deepEqual(patches, [{ secretSetIds: ["sst_b", "sst_c"] }]));
  await waitFor(() => assert.equal(app.client.isMutating() + app.client.isFetching(), 0));
  assert.equal((screen.getByLabelText("Name") as HTMLInputElement).value, "Typed");
  root.unmount();
});

test("a set change on its way survives closing the sheet, and a later refusal shows on the card", async () => {
  patches = [];
  const answers: ((answer: { status: number }) => void)[] = [];
  answerPatch = () => new Promise((resolve) => answers.push(resolve));
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const app = renderAppWithClient(apiOrigin, "/t/tnt_a/personas/prs_a");
  root = app.root;

  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fireEvent.click(await screen.findByText("sst_c", { selector: "label *" }));
  await waitFor(() => assert.equal(answers.length, 1));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fireEvent.click(await screen.findByText("sst_d", { selector: "label *" }));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  answers[0]?.({ status: 200 });
  await waitFor(() => assert.equal(answers.length, 2));
  assert.deepEqual(patches, [{ secretSetIds: ["sst_b", "sst_c"] }, { secretSetIds: ["sst_b", "sst_c", "sst_d"] }]);
  answers[1]?.({ status: 409 });
  await screen.findByText("Sets overlap");
  assert.ok(screen.queryByRole("dialog") === null);
  await waitFor(() => assert.equal(app.client.isMutating() + app.client.isFetching(), 0));
});
