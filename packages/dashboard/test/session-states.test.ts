import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Root } from "react-dom/client";
import { createServer as createViteServer } from "vite";
import { page } from "./page.ts";

type AppShellModule = typeof import("../src/shell/app-shell.tsx");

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
const { notifyUpdate } = (await vite.ssrLoadModule("/src/shell/app-shell.tsx")) as AppShellModule;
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
};

const host = {
  hostId: "hst_a",
  tenantId: "tnt_a",
  name: "host-a",
  state: "Online",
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
  sessionLifecycle: {},
  resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
  tumpelMcp: false,
  files: [],
  createdAt: 1,
  updatedAt: 1,
};

const session = (sessionId: string, name: string, state: string, updatedAt: number) => ({
  sessionId,
  name,
  tenantId: "tnt_a",
  principalId: "prn_a",
  hostId: "hst_a",
  boxId: `box_${sessionId}`,
  personaId: "prs_a",
  repository: "https://github.com/owner/repo-name",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "claude-opus-5-5",
  state,
  lastTurnId: `trn_${sessionId}`,
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-01T12:00:00Z",
  lastTurn: {
    turnId: `trn_${sessionId}`,
    tenantId: "tnt_a",
    sessionId,
    boxId: `box_${sessionId}`,
    prompt: "Fix the bug.",
    state: "Completed",
    lineCount: 1,
    createdAt: 1,
    updatedAt: 2,
  },
  boxRetention: "Auto",
  createdAt: 1,
  updatedAt,
});

const suspendedSession = session("ses_suspended", "wise owl", "Suspended", 10);
const queued = session("ses_queued", "queued start", "Queued", 9);
const queuedSession = {
  ...queued,
  lastTurnState: "Offered",
  lastTurn: { ...queued.lastTurn, state: "Offered" },
};
const stoppedSession = session("ses_stopped", "still heron", "Stopped", 8);
const unknownStateSession = session("ses_future", "quiet heron", "StateFromANewerControlPlane", 5);

const failedSession = (sessionId: string, name: string, reason: string, detail: string) => {
  const idle = session(sessionId, name, "Idle", 4);
  return {
    ...idle,
    lastTurnState: "Failed",
    lastTurn: { ...idle.lastTurn, state: "Failed", reason, detail, failedAt: "2026-12-01T12:00:00Z" },
  };
};
const unknownReasonSession = failedSession(
  "ses_reason",
  "plain wren",
  "ReasonFromANewerControlPlane",
  "A newer failure.",
);
const evictedSession = failedSession(
  "ses_evicted",
  "calm egret",
  "Evicted",
  "The control plane evicted this session's box on host-a while the turn ran. The host had 212 MiB of memory free.",
);

let controlPlane: Server;
let root: Root | undefined;
let listedSessions = [suspendedSession];
let queuedArchiveState = "Archived";
const sentPrompts: string[] = [];
const suspendedTurnOrders: (string | null)[] = [];
const olderSuspendedTurn = {
  ...suspendedSession.lastTurn,
  turnId: "trn_ses_suspended_older",
  prompt: "An older prompt.",
  createdAt: 0,
  updatedAt: 0,
};

before(async () => {
  window.localStorage.setItem(
    "tumpel.signins",
    JSON.stringify({
      tnt_a: {
        tenantId: "tnt_a",
        tenantName: "Tenant",
        email: "user@example.com",
        refreshToken: "refresh",
        signedInAt: 1,
      },
    }),
  );
  controlPlane = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "POST" && url.pathname === "/v1/sessions/ses_suspended/turns") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        const parsed: unknown = JSON.parse(body);
        const prompt =
          typeof parsed === "object" && parsed !== null && "prompt" in parsed && typeof parsed.prompt === "string"
            ? parsed.prompt
            : "";
        sentPrompts.push(prompt);
        reply(200, {
          turnId: "trn_ses_suspended_2",
          tenantId: "tnt_a",
          sessionId: "ses_suspended",
          boxId: "box_ses_suspended",
          prompt,
          state: "Offered",
          lineCount: 0,
          createdAt: 3,
          updatedAt: 3,
        });
      });
      return;
    }
    if (url.pathname === "/v1/whoami") return reply(200, whoami);
    if (request.method === "POST" && url.pathname === "/v1/sessions/ses_queued/stop") {
      return reply(200, { ...queuedSession, state: "Stopping", updatedAt: 11 });
    }
    if (request.method === "POST" && url.pathname === "/v1/sessions/ses_queued/archive") {
      return reply(200, { ...queuedSession, state: queuedArchiveState, updatedAt: 11 });
    }
    if (request.method === "POST" && url.pathname === "/v1/sessions/ses_stopped/archive") {
      return reply(200, { ...stoppedSession, state: "Archived", updatedAt: 11 });
    }
    if (url.pathname === "/v1/hosts") return reply(200, page([host]));
    if (url.pathname === "/v1/personas") return reply(200, page([persona]));
    if (url.pathname === "/v1/members") return reply(200, page([whoami.principal]));
    if (url.pathname === "/v1/triggers") return reply(200, page([]));
    if (url.pathname === "/v1/harnesses") return reply(200, page([]));
    if (url.pathname === "/v1/metrics") return reply(200, { metrics: [] });
    if (url.pathname === "/v1/sessions") return reply(200, page(listedSessions));
    if (url.pathname === "/v1/sessions/ses_suspended") return reply(200, suspendedSession);
    if (url.pathname === "/v1/sessions/ses_queued") return reply(200, queuedSession);
    if (url.pathname === "/v1/sessions/ses_future") return reply(200, unknownStateSession);
    if (url.pathname === "/v1/sessions/ses_reason") return reply(200, unknownReasonSession);
    if (url.pathname === "/v1/sessions/ses_evicted") return reply(200, evictedSession);
    if (
      url.pathname === "/v1/sessions/ses_reason/transcript" ||
      url.pathname === "/v1/sessions/ses_evicted/transcript"
    ) {
      return reply(200, { form: "Raw", sessionState: "Idle", lines: [], cursor: 0, finished: true });
    }
    const latestSuspendedTurn = { ...suspendedSession.lastTurn, prompt: "Read this prompt from the turn." };
    if (url.pathname === "/v1/sessions/ses_suspended/turns") {
      suspendedTurnOrders.push(url.searchParams.get("order"));
      const { prompt: _, ...summary } =
        url.searchParams.get("after") === "older" ? latestSuspendedTurn : olderSuspendedTurn;
      return reply(200, {
        items: [summary],
        nextCursor: url.searchParams.get("after") === "older" ? null : "older",
      });
    }
    const turns = [
      latestSuspendedTurn,
      olderSuspendedTurn,
      queuedSession.lastTurn,
      unknownStateSession.lastTurn,
      unknownReasonSession.lastTurn,
      evictedSession.lastTurn,
    ];
    const listed = turns.find((turn) => url.pathname === `/v1/sessions/${turn.sessionId}/turns`);
    if (listed !== undefined) {
      const { prompt: _, ...summary } = listed;
      return reply(200, page([summary]));
    }
    const read = turns.find((turn) => url.pathname === `/v1/turns/${turn.turnId}`);
    if (read !== undefined) return reply(200, read);
    if (url.pathname === "/v1/sessions/ses_suspended/transcript") {
      return reply(200, {
        form: "Raw",
        sessionState: "Suspended",
        lines: [
          {
            sessionId: "ses_suspended",
            lineSeq: 1,
            tenantId: "tnt_a",
            turnId: url.searchParams.get("turnId") ?? "trn_ses_suspended",
            text: "Saved state.",
            createdAt: 1,
          },
        ],
        cursor: 1,
        finished: true,
      });
    }
    if (url.pathname === "/v1/sessions/ses_queued/transcript") {
      return reply(200, {
        form: "Raw",
        sessionState: "Queued",
        lines: [],
        cursor: 0,
        finished: true,
      });
    }
    if (url.pathname === "/v1/sessions/ses_future/transcript") {
      return reply(200, {
        form: "Raw",
        sessionState: "StateFromANewerControlPlane",
        lines: [
          {
            sessionId: "ses_future",
            lineSeq: 1,
            tenantId: "tnt_a",
            turnId: url.searchParams.get("turnId") ?? "trn_ses_future",
            text: "Future output.",
            createdAt: 1,
          },
        ],
        cursor: 1,
        finished: true,
      });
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
  root?.unmount();
  await new Promise((resolve) => setTimeout(resolve, 10));
  window.localStorage.clear();
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await GlobalRegistrator.unregister();
});

test("a suspended session renders in the session list and detail from a real API read", async () => {
  listedSessions = [suspendedSession];
  sentPrompts.length = 0;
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/sessions"] }),
    }),
  );

  const link = await screen.findByRole("link", { name: "wise owl" }, { timeout: 60_000 });
  const row = link.closest("tr");
  if (row === null) assert.fail("expected a session row");
  within(row).getByText("Suspended");
  within(row).getByRole("button", { name: "Archive" });
  assert.equal(within(row).queryByRole("button", { name: "Stop" }), null);

  const filter = screen.getByRole("button", { name: "Suspended" });
  fireEvent.click(filter);
  await waitFor(() => assert.equal(filter.getAttribute("aria-pressed"), "true"));
  fireEvent.click(await screen.findByRole("link", { name: "wise owl" }));
  await screen.findByText("Saved state.", undefined, { timeout: 10_000 });
  await screen.findByText("Read this prompt from the turn.", undefined, { timeout: 10_000 });
  assert.equal(screen.queryByText("An older prompt."), null);
  assert.deepEqual(suspendedTurnOrders.slice(0, 2), ["CreatedAscending", "CreatedAscending"]);
  screen.getByText("Suspended");
  assert.equal(screen.getByRole<HTMLButtonElement>("button", { name: "Archive" }).disabled, false);
  assert.equal(screen.queryByRole("button", { name: "Stop session" }), null);
  screen.getByText("A send boots a fresh box from the retained disk.");

  fireEvent.change(screen.getByRole("textbox", { name: "Next prompt" }), { target: { value: "Continue." } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => assert.deepEqual(sentPrompts, ["Continue."]), { timeout: 10_000 });
});

test("an unknown session state renders without throwing and shows the update message", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [suspendedSession, unknownStateSession];
  const notices: unknown[][] = [];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => {
      notices.push(unrecognised);
      notifyUpdate(unrecognised);
    },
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/sessions"] }),
    }),
  );

  const link = await screen.findByRole("link", { name: "quiet heron" }, { timeout: 10_000 });
  const row = link.closest("tr");
  if (row === null) assert.fail("expected a session row");
  within(row).getByText("Unknown");
  assert.equal(within(row).queryByText("Unrecognised"), null);
  assert.equal(within(row).queryByRole("button", { name: "Stop" }), null);
  assert.equal(within(row).queryByRole("button", { name: "Archive" }), null);
  await screen.findByText("This dashboard may need an update", undefined, { timeout: 10_000 });
  await screen.findByText(
    'The service sent something this version does not recognise: "StateFromANewerControlPlane". Reload the page; an update likely fixes it.',
    undefined,
    { timeout: 10_000 },
  );
  assert.deepEqual(notices, [["StateFromANewerControlPlane"]]);

  fireEvent.click(link);
  await screen.findByText("Future output.", undefined, { timeout: 10_000 });
  screen.getByText("Unknown");
  assert.equal(screen.queryByText("Unrecognised"), null);
  screen.getByText("This session is in a state this dashboard does not recognise.");
  screen.getByText("The transcript stays readable. Reload the page to update the dashboard.");
  assert.equal(screen.queryByRole("textbox", { name: "Next prompt" }), null);
  assert.equal(screen.queryByRole("button", { name: "Archive" }), null);
  assert.equal(screen.queryByRole("button", { name: "Stop session" }), null);
});

test("a turn that failed for an unknown reason shows the update message while the page and an Evicted turn work", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [suspendedSession, unknownReasonSession, evictedSession];
  const notices: unknown[][] = [];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => {
      notices.push(unrecognised);
      notifyUpdate(unrecognised);
    },
  );
  const history = createMemoryHistory({ initialEntries: ["/t/tnt_a/sessions"] });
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
      history,
    }),
  );

  await screen.findByRole("link", { name: "wise owl" }, { timeout: 10_000 });
  await screen.findByText(
    'The service sent something this version does not recognise: "ReasonFromANewerControlPlane". Reload the page; an update likely fixes it.',
    undefined,
    { timeout: 10_000 },
  );
  assert.deepEqual(notices, [["ReasonFromANewerControlPlane"]]);

  fireEvent.click(screen.getByRole("link", { name: "plain wren" }));
  await screen.findByText("Turn 1 failed: Unknown", undefined, { timeout: 10_000 });
  screen.getByRole("textbox", { name: "Next prompt" });

  history.push("/t/tnt_a/sessions/ses_evicted");
  await screen.findByText("Turn 1 stopped: the host ran short of memory", undefined, { timeout: 10_000 });
  screen.getByText("Evicted, 1 lines");
  screen.getByText(
    "Nothing to fix. The session keeps a snapshot of this turn. Send the next prompt to resume from it.",
  );
});

test("stop and archive follow the response when a queued start began before confirmation", async () => {
  listedSessions = [queuedSession, stoppedSession];
  queuedArchiveState = "Archived";
  for (const { action, confirm, toast } of [
    {
      action: "stop",
      confirm: "Stop session",
      toast: "Stopping. Tumpel takes the last snapshot, then removes the box.",
    },
    { action: "archive", confirm: "Archive", toast: "Archived. The transcript stays readable." },
  ] as const) {
    root?.unmount();
    document.body.innerHTML = "";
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
        history: createMemoryHistory({
          initialEntries: [`/t/tnt_a/sessions/ses_queued/turns/trn_ses_queued#${action}`],
        }),
      }),
    );

    const dialog = await screen.findByRole("dialog", undefined, { timeout: 60_000 });
    fireEvent.click(within(dialog).getByRole("button", { name: confirm }));
    await screen.findByText(toast, undefined, { timeout: 10_000 });
    await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
    screen.getByRole("heading", { name: "queued start" });
    assert.equal(screen.queryByText("Deleted the queued start."), null);
  }
});

test("bulk archive says that a mixed selection deleted its queued starts", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [queuedSession, stoppedSession];
  queuedArchiveState = "Queued";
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
      history: createMemoryHistory({ initialEntries: ["/t/tnt_a/sessions"] }),
    }),
  );

  fireEvent.click(await screen.findByRole("checkbox", { name: "Select queued start" }, { timeout: 60_000 }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select still heron" }));
  fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Archive 2" }));
  await screen.findByText("Archived 2 sessions. The transcripts stay readable.");
  await screen.findByText("Tumpel deleted the queued starts. Their prompts never ran.");
  await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
});
