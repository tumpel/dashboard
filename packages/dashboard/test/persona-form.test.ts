import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";
import { page } from "./page.ts";

const persona = {
  personaId: "prs_a",
  tenantId: "tnt_a",
  name: "Reviewer",
  harness: "ClaudeCode",
  secretSetId: "sst_a",
  secretSetIds: ["sst_a"],
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  tumpelMcp: false,
  boxDiskMib: 1024,
  files: [],
  createdAt: 1,
  updatedAt: 1,
};

const limited = { ...persona, personaId: "prs_b", name: "Foreman", maxIdleSeconds: 1800 };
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

let controlPlane: Server;
let root: Root;
let puts: unknown[] = [];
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
    if (stored !== undefined) {
      reads += 1;
      return reply(200, stored);
    }
    if (request.url === "/v1/harnesses") return reply(200, page([claudeCode]));
    if (["/v1/harnesses/pins", "/v1/secret-sets", "/v1/connectors"].includes(request.url ?? "")) {
      return reply(200, page([]));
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

test("saving a persona with a 1024 MiB box disk and no idle limit keeps that disk and sends no idle limit", async () => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/personas/prs_a");

  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await screen.findByText("Reviewer saved.");
  await waitFor(() => assert.equal(reads, 2));
  assert.deepEqual(puts, [
    { name: "Reviewer", secretSetId: "sst_a", connectorIds: [], files: [], tumpelMcp: false, boxDiskMib: 1024 },
  ]);
  root.unmount();
});

test("entering 1800 maximum idle seconds sends 1800", async () => {
  puts = [];
  reads = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/personas/prs_a");

  const field = await screen.findByLabelText("Maximum idle seconds");
  assert.equal((field as HTMLInputElement).value, "");
  fireEvent.change(field, { target: { value: "1800" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("Reviewer saved.");
  await waitFor(() => assert.equal(reads, 2));
  assert.deepEqual(puts, [
    {
      name: "Reviewer",
      secretSetId: "sst_a",
      connectorIds: [],
      files: [],
      maxIdleSeconds: 1800,
      tumpelMcp: false,
      boxDiskMib: 1024,
    },
  ]);
  root.unmount();
});

test("clearing a stored 1800 maximum idle seconds sends 0", async () => {
  puts = [];
  reads = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/personas/prs_b");

  const field = await screen.findByLabelText("Maximum idle seconds");
  assert.equal((field as HTMLInputElement).value, "1800");
  fireEvent.change(field, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("Foreman saved.");
  await waitFor(() => assert.equal(reads, 2));
  assert.deepEqual(puts, [
    {
      name: "Foreman",
      secretSetId: "sst_a",
      connectorIds: [],
      files: [],
      maxIdleSeconds: 0,
      tumpelMcp: false,
      boxDiskMib: 1024,
    },
  ]);
});
