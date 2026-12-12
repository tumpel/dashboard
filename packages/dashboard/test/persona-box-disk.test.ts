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
const puts: unknown[] = [];

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "PUT" && request.url === "/v1/personas/prs_a") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        puts.push(JSON.parse(body));
        reply(200, persona);
      });
      return;
    }
    if (request.url === "/v1/personas/prs_a") return reply(200, persona);
    if (request.url === "/v1/harnesses") return reply(200, [claudeCode]);
    if (["/v1/harnesses/pins", "/v1/secret-sets", "/v1/connectors"].includes(request.url ?? "")) {
      return reply(200, []);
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
  await new Promise((resolve) => setTimeout(resolve, 10));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await GlobalRegistrator.unregister();
});

test("saving a persona with a 1024 MiB box disk keeps that disk on the PUT", async () => {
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/personas/prs_a"] }),
    }),
  );

  fireEvent.click(await screen.findByRole("button", { name: "Save" }, { timeout: 60_000 }));
  await waitFor(() => assert.equal(puts.length, 1), { timeout: 10_000 });
  assert.deepEqual(puts, [
    { name: "Reviewer", secretSetId: "sst_a", connectorIds: [], files: [], tumpelMcp: false, boxDiskMib: 1024 },
  ]);
});
