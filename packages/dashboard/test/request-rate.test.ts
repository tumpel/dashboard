import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, mock, test } from "node:test";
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
const { screen } = await import("@testing-library/dom");
const { createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createMemoryHistory } = await import("@tanstack/react-router");

const turn = {
  turnId: "trn_1",
  tenantId: "tnt_a",
  sessionId: "ses_1",
  boxId: "box_1",
  prompt: "Fix the bug.",
  lineCount: 0,
  state: "Running",
  createdAt: 1,
  updatedAt: 1,
};
const session = {
  sessionId: "ses_1",
  tenantId: "tnt_a",
  principalId: "prn_1",
  hostId: "hst_1",
  boxId: "box_1",
  personaId: "per_1",
  repository: "tumpel/dashboard",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_1" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "a-model",
  state: "Running",
  lastTurnId: "trn_1",
  lastTurnState: "Running",
  lastTurnAt: "2026-12-05T12:00:00Z",
  lastTurn: turn,
  boxRetention: "Auto",
  createdAt: 1,
  updatedAt: 1,
};

let controlPlane: Server;
const requests = new Map<string, number>();
let cursor = 0;

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    requests.set(path, (requests.get(path) ?? 0) + 1);
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (["/v1/personas", "/v1/hosts", "/v1/harnesses"].includes(path)) return reply(200, []);
    if (path === "/v1/sessions") return reply(200, [session]);
    if (path === "/v1/sessions/ses_1") return reply(200, session);
    if (path === "/v1/sessions/ses_1/turns") return reply(200, [turn]);
    if (path === "/v1/sessions/ses_1/transcript") {
      cursor += 1;
      const line = {
        sessionId: "ses_1",
        lineSeq: cursor,
        tenantId: "tnt_a",
        turnId: "trn_1",
        text: "{}",
        createdAt: 1,
      };
      return reply(200, { form: "Raw", sessionState: "Running", lines: [line], cursor, finished: false });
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
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await GlobalRegistrator.unregister();
});

const settle = async () => {
  for (let turn = 0; turn < 40; turn += 1) await new Promise((resolve) => setImmediate(resolve));
};

const openTab = async (path: string): Promise<Root> => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    () => undefined,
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
      history: createMemoryHistory({ initialEntries: [path] }),
    }),
  );
  return root;
};

const minuteOf = async (path: string, ready: string): Promise<Record<string, number>> => {
  const root = await openTab(path);
  await screen.findByText(ready, undefined, { timeout: 60_000 });
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  requests.clear();
  for (let tick = 0; tick < 600; tick += 1) {
    mock.timers.tick(100);
    await settle();
  }
  const counted = Object.fromEntries(requests);
  mock.timers.reset();
  root.unmount();
  await new Promise((resolve) => setTimeout(resolve, 10));
  return counted;
};

const total = (minute: Record<string, number>): number => Object.values(minute).reduce((sum, count) => sum + count, 0);

test("an open tab on a turn that writes a line every read sends under 100 of the 600 requests a minute", async () => {
  const minute = await minuteOf("/t/tnt_a/sessions/ses_1", "Reading live");
  assert.ok(total(minute) < 100, JSON.stringify(minute));
});
