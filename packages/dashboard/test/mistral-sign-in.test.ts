import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Root } from "react-dom/client";
import { createServer as createViteServer } from "vite";
import { page } from "./page.ts";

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
const { fireEvent, screen, within } = await import("@testing-library/dom");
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

const secretSet = {
  secretSetId: "sst_a",
  tenantId: "tnt_a",
  name: "Vibe",
  keys: [{ kind: "Variable", name: "DEBUG", updatedAt: 1 }],
  createdAt: 1,
  updatedAt: 1,
};

const signIn = (status: unknown) => ({
  mistralSignInId: "msi_a",
  tenantId: "tnt_a",
  principalId: "prn_a",
  secretSetId: "sst_a",
  status,
  createdAt: 1,
  updatedAt: 1,
});

const awaiting = {
  state: "AwaitingSignIn",
  signInUrl: "https://console.mistral.ai/vibe/sign-in?process_id=p&complete_token=c",
  expiresAt: "2099-12-07T23:30:44.715877+00:00",
};

type Reply = { status: number; body: unknown; delayMs?: number };

let controlPlane: Server;
let root: Root | undefined;
let starts: Reply[] = [];
let reads: Reply[] = [];
const requests: string[] = [];
const readTimes: number[] = [];

before(async () => {
  window.localStorage.setItem(
    "tumpel.signins",
    JSON.stringify({
      tnt_a: { tenantId: "tnt_a", tenantName: "Tenant", email: "user@example.com", refreshToken: "r", signedInAt: 1 },
    }),
  );
  controlPlane = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = ({ status, body, delayMs = 0 }: Reply) => {
      setTimeout(() => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(body));
      }, delayMs);
    };
    const next = (queue: Reply[]): Reply => queue.shift() ?? assert.fail(`no reply left for ${url.pathname}`);
    if (url.pathname.startsWith("/v1/mistral-connection/")) requests.push(`${request.method} ${url.pathname}`);
    if (request.method === "POST" && url.pathname === "/v1/mistral-connection/sign-in") return reply(next(starts));
    if (url.pathname === "/v1/mistral-connection/sign-ins/msi_a") {
      readTimes.push(Date.now());
      return reply(next(reads));
    }
    if (url.pathname === "/v1/whoami") return reply({ status: 200, body: whoami });
    if (url.pathname === "/v1/secret-sets/sst_a") return reply({ status: 200, body: secretSet });
    if (url.pathname === "/v1/secret-sets") return reply({ status: 200, body: page([secretSet]) });
    if (["/v1/hosts", "/v1/personas", "/v1/sessions", "/v1/triggers", "/v1/harnesses"].includes(url.pathname)) {
      return reply({ status: 200, body: page([]) });
    }
    reply({
      status: 404,
      body: {
        type: "about:blank",
        title: "Not found",
        status: 404,
        code: "NotFound",
        detail: "No stub.",
        fix: "None.",
      },
    });
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
});

beforeEach(() => {
  root?.unmount();
  document.body.innerHTML = "";
  requests.length = 0;
  readTimes.length = 0;
});

after(async () => {
  root?.unmount();
  await new Promise((resolve) => setTimeout(resolve, 10));
  window.localStorage.clear();
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await GlobalRegistrator.unregister();
});

const openMistralCard = async (): Promise<HTMLElement> => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    () => undefined,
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/secrets/sst_a/add"] }),
    }),
  );
  fireEvent.click(await screen.findByRole("link", { name: /Mistral Vibe sign-in/ }, { timeout: 60_000 }));
  const section = await screen.findByRole("region", { name: "Mistral Vibe sign-in" });
  within(section).getByText("Sign in with your Mistral account. Your key is stored here as MISTRAL_API_KEY.");
  within(section).getByText("Not connected");
  return section;
};

test("a read that waits on a slow exchange saves the key in one response", async () => {
  starts = [{ status: 200, body: signIn(awaiting) }];
  reads = [{ status: 200, body: signIn({ state: "Completed", completedAt: "2026-12-07T23:22:00Z" }), delayMs: 16_000 }];
  const section = await openMistralCard();
  fireEvent.click(within(section).getByRole("button", { name: "Sign in to Mistral Vibe" }));

  await within(section).findByText("Open this link and approve the sign-in. This page updates by itself.");
  const link = within(section).getByRole("link", { name: /Open the Mistral sign-in page/ });
  assert.equal(link.getAttribute("href"), awaiting.signInUrl);
  within(section).getByText(/^Finish within \d+:\d\d\.$/);
  within(section).getByText("Setting up");
  within(section).getByRole("button", { name: "Close" });

  await within(section).findByRole("heading", { name: "Mistral Vibe key saved." }, { timeout: 20_000 });
  within(section).getByText("The secret set holds MISTRAL_API_KEY.");
  within(section).getByText("Connected");
  within(section).getByRole("button", { name: "Done" });
  assert.deepEqual(requests, ["POST /v1/mistral-connection/sign-in", "GET /v1/mistral-connection/sign-ins/msi_a"]);
});

test("a sign-in another reader is exchanging is read every 3 seconds until it completes", async () => {
  starts = [{ status: 200, body: signIn(awaiting) }];
  reads = [
    { status: 200, body: signIn(awaiting) },
    { status: 200, body: signIn({ state: "Exchanging", exchangeDueAt: "2099-12-07T23:22:00Z" }) },
    { status: 200, body: signIn({ state: "Completed", completedAt: "2026-12-07T23:22:00Z" }) },
  ];
  const section = await openMistralCard();
  fireEvent.click(within(section).getByRole("button", { name: "Sign in to Mistral Vibe" }));

  await within(section).findByText("Saving your Mistral Vibe key.", undefined, { timeout: 10_000 });
  within(section).getByText("Setting up");
  within(section).getByRole("button", { name: "Close" });
  await within(section).findByRole("heading", { name: "Mistral Vibe key saved." }, { timeout: 10_000 });
  await new Promise((resolve) => setTimeout(resolve, 3500));
  assert.equal(readTimes.length, 3);
  const [first = 0, second = 0, third = 0] = readTimes;
  for (const gap of [second - first, third - second]) assert.ok(gap >= 2900 && gap < 4500, `read gap ${gap} ms`);
});

test("each failure reason shows its title and detail and offers a new sign-in", async () => {
  const failures = [
    {
      reason: "Expired",
      title: "The sign-in ran out of time",
      detail:
        "The sign-in ran out of time before it was approved. Start a new sign-in and approve it within the time shown.",
    },
    {
      reason: "Denied",
      title: "The sign-in was denied",
      detail: "The sign-in was denied on the Mistral page. Start a new sign-in and approve it.",
    },
    {
      reason: "KeyNotStored",
      title: "The key was not stored",
      detail:
        "Mistral made a key that this set could not take, so it was discarded. Delete the new key in the Mistral console, then start a new sign-in on a set that exists.",
    },
    {
      reason: "Failed",
      title: "Mistral Vibe sign-in failed",
      detail: "Mistral stopped answering this sign-in. Start a new sign-in.",
    },
  ];
  starts = failures.map(() => ({ status: 200, body: signIn(awaiting) }));
  reads = failures.map(({ reason, detail }) => ({
    status: 200,
    body: signIn({ state: "Failed", reason, detail, failedAt: "2026-12-07T23:22:00Z" }),
  }));
  const section = await openMistralCard();
  fireEvent.click(within(section).getByRole("button", { name: "Sign in to Mistral Vibe" }));
  for (const [index, { title, detail }] of failures.entries()) {
    await within(section).findByText(title, undefined, { timeout: 10_000 });
    const alert = within(section).getByRole("alert");
    within(alert).getByText(detail);
    within(alert).getByText("The secret set is unchanged.");
    within(section).getByText("Failed");
    within(alert).getByRole("button", { name: "Start a new sign-in" });
    if (index === failures.length - 1) break;
    fireEvent.click(within(alert).getByRole("button", { name: "Start a new sign-in" }));
  }
  assert.equal(requests.filter((sent) => sent.startsWith("POST")).length, failures.length);
});

test("a sign-in Mistral does not start shows a message and keeps the button", async () => {
  starts = [
    {
      status: 502,
      body: {
        type: "about:blank",
        title: "Mistral did not start a sign-in",
        status: 502,
        code: "MistralUnavailable",
        detail: "Mistral did not answer within 15 seconds. Nothing was stored.",
        fix: "Try again later.",
      },
    },
  ];
  reads = [];
  const section = await openMistralCard();
  fireEvent.click(within(section).getByRole("button", { name: "Sign in to Mistral Vibe" }));
  const alert = await within(section).findByRole("alert", undefined, { timeout: 10_000 });
  within(alert).getByText("Mistral did not start a sign-in");
  within(alert).getByText("Mistral did not answer within 15 seconds. Nothing was stored.");
  within(alert).getByText("Try again later.");
  assert.equal(within(section).getAllByRole("alert").length, 1);
  within(section).getByRole("button", { name: "Sign in to Mistral Vibe" });
  within(section).getByText("Not connected");
  assert.deepEqual(requests, ["POST /v1/mistral-connection/sign-in"]);
});

test("a failed read keeps the set unchanged and offers to check again", async () => {
  starts = [{ status: 200, body: signIn(awaiting) }];
  reads = [
    {
      status: 500,
      body: {
        type: "about:blank",
        title: "The control plane failed",
        status: 500,
        code: "Internal",
        detail: "The read failed.",
        fix: "Check again.",
      },
    },
    { status: 200, body: signIn(awaiting) },
  ];
  const section = await openMistralCard();
  fireEvent.click(within(section).getByRole("button", { name: "Sign in to Mistral Vibe" }));
  await within(section).findByText("Unchanged", undefined, { timeout: 10_000 });
  await new Promise((resolve) => setTimeout(resolve, 3500));
  assert.equal(readTimes.length, 1);
  fireEvent.click(within(section).getByRole("button", { name: "Check again" }));
  await within(section).findByText("Open this link and approve the sign-in. This page updates by itself.", undefined, {
    timeout: 10_000,
  });
});
