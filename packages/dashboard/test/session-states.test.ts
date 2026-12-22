import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import type { TranscriptView } from "../src/transcript.ts";
import { newestTurnsKey, turnTranscriptsKey } from "../src/transcript-queries.ts";
import {
  fireEvent,
  notifyUpdate,
  renderApp,
  renderAppWithClient,
  screen,
  unregisterDom,
  waitFor,
  within,
} from "./app.ts";
import { page } from "./page.ts";

const { flushSync } = await import("react-dom");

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
const buildSession = {
  ...session("ses_build", "calm heron", "Idle", 4),
  harness: "Codex",
  prebuildLayer: { layer: "None", reason: "BuildsPrebuild", detail: "The session builds a prebuild." },
};
const compactHarness = {
  harness: "Codex",
  harnessVersion: "0.169.1",
  credentialChoice: "CatalogOrder",
  credentials: [
    {
      provider: "OpenAi",
      kind: "ApiKey",
      variable: "OPENAI_API_KEY",
      fixed: [],
      arguments: [],
      costBasis: "Billed",
      modelSupport: { kind: "ProviderChecked" },
    },
  ],
  personaFilePaths: [],
  installRecipe: { kind: "Npm", package: "@openai/codex", packageVersion: "0.169.1" },
  compactTranscript: true,
  goals: false,
};

const pricedSession = { ...session("ses_priced", "keen finch", "Idle", 7), harness: "Codex" };

let controlPlane: Server;
let heldTranscript: { turnId: string; until: Promise<void> } | undefined;
let pricedTranscript: { lines: { lineSeq: number; costMicroUsd: number }[]; finished: boolean };
let root: Root | undefined;
let listedSessions = [suspendedSession];
let queuedArchiveState = "Archived";
const sentPrompts: string[] = [];
const suspendedTurnOrders: (string | null)[] = [];
const suspendedTurnReads: string[] = [];
let holdSuspendedTurns: (() => Promise<void>) | undefined;
const panelReads = new Map<string, unknown>();
const sentTurn = {
  turnId: "trn_ses_suspended_2",
  tenantId: "tnt_a",
  sessionId: "ses_suspended",
  boxId: "box_ses_suspended",
  state: "Offered",
  lineCount: 0,
  createdAt: 3,
  updatedAt: 3,
};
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
    if (panelReads.has(url.pathname)) return reply(200, panelReads.get(url.pathname));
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
        reply(200, { ...sentTurn, prompt });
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
    if (url.pathname === "/v1/harnesses") return reply(200, page([compactHarness]));
    if (url.pathname === "/v1/metrics") return reply(200, { metrics: [] });
    if (url.pathname === "/v1/sessions") return reply(200, page(listedSessions));
    if (url.pathname === "/v1/sessions/ses_suspended") return reply(200, suspendedSession);
    if (url.pathname === "/v1/sessions/ses_queued") return reply(200, queuedSession);
    if (url.pathname === "/v1/sessions/ses_future") return reply(200, unknownStateSession);
    if (url.pathname === "/v1/sessions/ses_reason") return reply(200, unknownReasonSession);
    if (url.pathname === "/v1/sessions/ses_evicted") return reply(200, evictedSession);
    if (url.pathname === "/v1/sessions/ses_build") return reply(200, buildSession);
    if (url.pathname === "/v1/sessions/ses_priced") return reply(200, pricedSession);
    if (url.pathname === "/v1/sessions/ses_priced/transcript") {
      const after = Number(url.searchParams.get("after"));
      const lines = pricedTranscript.lines
        .filter(({ lineSeq }) => lineSeq > after)
        .map(({ lineSeq, costMicroUsd }) => ({
          lineSeq,
          text: "[result]",
          parts: [{ kind: "Report", text: "[result]", usage: { costMicroUsd } }],
        }));
      return reply(200, {
        form: "Compact",
        sessionId: "ses_priced",
        sessionState: "Idle",
        turns: lines.length === 0 ? [] : [{ turnId: "trn_ses_priced", lines }],
        cursor: lines.at(-1)?.lineSeq ?? after,
        finished: pricedTranscript.finished,
      });
    }
    if (url.pathname === "/v1/sessions/ses_build/transcript") {
      if (url.searchParams.has("compact")) {
        return reply(422, {
          type: "about:blank",
          title: "Transcript line is not JSON",
          status: 422,
          code: "TranscriptLineUnreadable",
          detail: "Line 1 is not JSON.",
          fix: "Read the transcript without compact.",
        });
      }
      return reply(200, {
        form: "Raw",
        sessionState: "Idle",
        lines: [
          {
            sessionId: "ses_build",
            lineSeq: 1,
            tenantId: "tnt_a",
            turnId: "trn_ses_build",
            text: "added 1312 packages",
            createdAt: 1,
          },
        ],
        cursor: 1,
        finished: true,
      });
    }
    if (
      url.pathname === "/v1/sessions/ses_reason/transcript" ||
      url.pathname === "/v1/sessions/ses_evicted/transcript"
    ) {
      return reply(200, { form: "Raw", sessionState: "Idle", lines: [], cursor: 0, finished: true });
    }
    if (/^\/v1\/turns\/[^/]+\/steers$/.test(url.pathname)) return reply(200, page([]));
    const latestSuspendedTurn = { ...suspendedSession.lastTurn, prompt: "Read this prompt from the turn." };
    if (url.pathname === "/v1/sessions/ses_suspended/turns") {
      suspendedTurnOrders.push(url.searchParams.get("order"));
      suspendedTurnReads.push(`${url.searchParams.get("after") ?? "newest"} asked`);
      const { prompt: _older, ...older } = olderSuspendedTurn;
      if (url.searchParams.get("after") === "older") return reply(200, page([older]));
      const { prompt: _latest, ...latest } = latestSuspendedTurn;
      const newest = { items: sentPrompts.length === 0 ? [latest] : [sentTurn, latest], nextCursor: "older" };
      if (holdSuspendedTurns === undefined) return reply(200, newest);
      return void holdSuspendedTurns().then(() => {
        suspendedTurnReads.push("newest answered");
        reply(200, newest);
      });
    }
    const turns = [
      latestSuspendedTurn,
      olderSuspendedTurn,
      queuedSession.lastTurn,
      unknownStateSession.lastTurn,
      unknownReasonSession.lastTurn,
      evictedSession.lastTurn,
      buildSession.lastTurn,
      pricedSession.lastTurn,
    ];
    const listed = turns.find((turn) => url.pathname === `/v1/sessions/${turn.sessionId}/turns`);
    if (listed !== undefined) {
      const { prompt: _, ...summary } = listed;
      return reply(200, page([summary]));
    }
    const read = turns.find((turn) => url.pathname === `/v1/turns/${turn.turnId}`);
    if (read !== undefined) return reply(200, read);
    if (url.pathname === "/v1/sessions/ses_suspended/transcript") {
      const answer = {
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
      };
      if (heldTranscript?.turnId !== url.searchParams.get("turnId")) return reply(200, answer);
      return void heldTranscript?.until.then(() => reply(200, answer));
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
  await unregisterDom();
});

test("a suspended session renders in the session list and detail from a real API read", async () => {
  listedSessions = [suspendedSession];
  sentPrompts.length = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions?state=Suspended");

  const row = await screen.findByRole("link", { name: /wise owl/ }, { timeout: 60_000 });
  within(row).getByText("Suspended");
  fireEvent.click(row);
  await screen.findByText("Saved state.", undefined, { timeout: 10_000 });
  await screen.findByText("Read this prompt from the turn.", undefined, { timeout: 10_000 });
  assert.equal(screen.queryByText("An older prompt."), null);
  assert.ok(suspendedTurnOrders.includes("CreatedDescending"));
  screen.getByRole("heading", { name: "wise owl" });

  fireEvent.click(screen.getByRole("button", { name: /Details/ }));
  const panel = within(await screen.findByRole("dialog", { name: "wise owl" }));
  assert.equal(panel.getByRole<HTMLButtonElement>("button", { name: "Archive" }).disabled, false);
  assert.equal(panel.queryByRole("button", { name: "Stop the session" }), null);
  fireEvent.click(panel.getByRole("button", { name: "Close" }));

  fireEvent.change(await screen.findByRole("textbox", { name: "Send the next prompt" }), {
    target: { value: "Continue." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => assert.deepEqual(sentPrompts, ["Continue."]), { timeout: 10_000 });
  await screen.findByText("Continue.");
});

test("reaching the top while the turn list refreshes loads the earlier turns once the refresh ends", async (t) => {
  root?.unmount();
  document.body.innerHTML = "";
  sentPrompts.length = 0;
  let reachTop: (() => void) | undefined;
  const { IntersectionObserver } = globalThis;
  globalThis.IntersectionObserver = class extends IntersectionObserver {
    readonly #report: IntersectionObserverCallback;
    constructor(report: IntersectionObserverCallback) {
      super(report);
      this.#report = report;
    }
    override observe(target: Element): void {
      if (!target.textContent.includes("Loading earlier turns...")) return;
      reachTop = () => this.#report([{ target, isIntersecting: true } as IntersectionObserverEntry], this);
    }
    override disconnect(): void {
      reachTop = undefined;
    }
  };
  t.after(() => {
    globalThis.IntersectionObserver = IntersectionObserver;
    holdSuspendedTurns = undefined;
  });
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/sessions/ses_suspended");
  root = rendered.root;
  await waitFor(() => assert.ok(reachTop), { timeout: 10_000 });

  const received = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  holdSuspendedTurns = () => {
    received.resolve();
    return release.promise;
  };
  suspendedTurnReads.length = 0;
  const refreshed = rendered.client.invalidateQueries({ queryKey: newestTurnsKey("tnt_a", "ses_suspended") });
  await received.promise;
  flushSync(() => reachTop?.());
  assert.deepEqual(suspendedTurnReads, ["newest asked"]);
  release.resolve();
  await refreshed;

  await screen.findByText("An older prompt.", undefined, { timeout: 10_000 });
  assert.deepEqual(suspendedTurnReads, ["newest asked", "newest answered", "older asked"]);
});

test("the details panel keeps the API's newest-first order of handovers and stop failures", async (t) => {
  root?.unmount();
  document.body.innerHTML = "";
  t.after(() => panelReads.clear());
  const ids = { tenantId: "tnt_a", sessionId: "ses_suspended" };
  const handover = { ...ids, turnId: "trn_1", hostId: "hst_1", boxId: "box_1", repositoryCredentialSource: "None" };
  panelReads.set(
    "/v1/sessions/ses_suspended/credential-handovers",
    page([
      { ...handover, credentialHandoverId: "chd_2", variableNames: ["NEW_TOKEN"], createdAt: 2 },
      { ...handover, credentialHandoverId: "chd_1", variableNames: ["OLD_TOKEN"], createdAt: 1 },
    ]),
  );
  const failure = { ...ids, reason: "NotAnswered", failedAt: "2026-01-01T00:00:00Z" };
  panelReads.set(
    "/v1/sessions/ses_suspended/stop-failures",
    page([
      { ...failure, stopFailureId: "stf_2", detail: "New stop.", createdAt: 2 },
      { ...failure, stopFailureId: "stf_1", detail: "Old stop.", createdAt: 1 },
    ]),
  );
  root = renderApp(
    `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`,
    "/t/tnt_a/sessions/ses_suspended",
  );

  fireEvent.click(await screen.findByRole("button", { name: /Details/ }, { timeout: 10_000 }));
  const panel = within(await screen.findByRole("dialog", { name: "wise owl" }));
  const textsOf = async (text: RegExp) => (await panel.findAllByText(text)).map(({ textContent }) => textContent);
  assert.deepEqual(await textsOf(/_TOKEN$/), ["NEW_TOKEN", "OLD_TOKEN"]);
  assert.deepEqual(await textsOf(/ stop\.$/), ["New stop.", "Old stop."]);
});

test("an unknown session state renders without throwing and shows the update message", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [suspendedSession, unknownStateSession];
  const notices: unknown[][] = [];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions", (unrecognised) => {
    notices.push(unrecognised);
    notifyUpdate(unrecognised);
  });

  const row = await screen.findByRole("link", { name: /quiet heron/ }, { timeout: 10_000 });
  within(row).getByText("Unknown");
  assert.equal(within(row).queryByText("Unrecognised"), null);
  await screen.findByText("This dashboard may need an update", undefined, { timeout: 10_000 });
  await screen.findByText(
    'The service sent something this version does not recognise: "StateFromANewerControlPlane". Reload the page; an update likely fixes it.',
    undefined,
    { timeout: 10_000 },
  );
  assert.deepEqual(notices, [["StateFromANewerControlPlane"]]);

  fireEvent.click(row);
  await screen.findByText("Future output.", undefined, { timeout: 10_000 });
  assert.equal(screen.queryByText("Unrecognised"), null);
  screen.getByText(/This session is in a state this dashboard does not recognise/);
  assert.equal(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Next prompt" }).disabled, true);

  fireEvent.click(screen.getByRole("button", { name: /Details/ }));
  const panel = within(await screen.findByRole("dialog", { name: "quiet heron" }));
  assert.equal(panel.queryByRole("button", { name: "Archive" }), null);
  assert.equal(panel.queryByRole("button", { name: "Stop the session" }), null);
});

test("a turn that failed for an unknown reason shows the update message while the page and an Evicted turn work", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [suspendedSession, unknownReasonSession, evictedSession];
  const notices: unknown[][] = [];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions", (unrecognised) => {
    notices.push(unrecognised);
    notifyUpdate(unrecognised);
  });

  await screen.findByRole("link", { name: /wise owl/ }, { timeout: 10_000 });
  await screen.findByText(
    'The service sent something this version does not recognise: "ReasonFromANewerControlPlane". Reload the page; an update likely fixes it.',
    undefined,
    { timeout: 10_000 },
  );
  assert.deepEqual(notices, [["ReasonFromANewerControlPlane"]]);

  fireEvent.click(screen.getByRole("link", { name: /plain wren/ }));
  await screen.findByText("The last turn failed", undefined, { timeout: 10_000 });
  screen.getByText("A newer failure.");
  screen.getByRole("button", { name: "Try again" });
  screen.getByRole("textbox", { name: "Send the next prompt" });

  root.unmount();
  document.body.innerHTML = "";
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_evicted");
  await screen.findByText("The last turn stopped: the host ran short of memory", undefined, { timeout: 10_000 });
});

test("a session that builds a prebuild shows its plain log instead of the compact transcript", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_build");

  await screen.findByText("added 1312 packages", undefined, { timeout: 10_000 });
  assert.equal(screen.queryByRole("button", { name: "Raw lines" }), null);
});

test("a link to an older turn keeps loading while only the newest turn is ready", async (t) => {
  root?.unmount();
  document.body.innerHTML = "";
  sentPrompts.splice(0, sentPrompts.length, "Continue.");
  const release = Promise.withResolvers<void>();
  heldTranscript = { turnId: "trn_ses_suspended", until: release.promise };
  t.after(() => {
    heldTranscript = undefined;
    sentPrompts.length = 0;
  });
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/sessions/ses_suspended/turns/trn_ses_suspended");
  root = rendered.root;
  const newest = turnTranscriptsKey("tnt_a", "ses_suspended", sentTurn.turnId);
  await waitFor(
    () => {
      const [read] = rendered.client.getQueriesData<TranscriptView>({ queryKey: newest });
      assert.equal(read?.[1]?.drained, true);
      assert.equal(rendered.client.isFetching(), 1);
    },
    { timeout: 10_000 },
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  screen.getByText("Loading the transcript...");

  release.resolve();
  await screen.findByText("Read this prompt from the turn.", undefined, { timeout: 10_000 });
});

test("a completed turn shows only its time until the last read of its transcript, then its whole cost", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  pricedTranscript = { lines: [{ lineSeq: 1, costMicroUsd: 300_000 }], finished: false };
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/sessions/ses_priced");
  root = rendered.root;
  const transcript = turnTranscriptsKey("tnt_a", "ses_priced", "trn_ses_priced");
  await waitFor(
    () => {
      const [read] = rendered.client.getQueriesData<TranscriptView>({ queryKey: transcript });
      assert.equal(read?.[1]?.drained, true);
    },
    { timeout: 10_000 },
  );
  await screen.findByText("Turn 1 finished in 0 s.", undefined, { timeout: 10_000 });

  pricedTranscript = {
    lines: [
      { lineSeq: 1, costMicroUsd: 300_000 },
      { lineSeq: 2, costMicroUsd: 120_000 },
    ],
    finished: true,
  };
  await rendered.client.invalidateQueries({ queryKey: transcript });
  await screen.findByText("Turn 1 finished in 0 s. $0.42", undefined, { timeout: 10_000 });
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
    root = renderApp(apiOrigin, `/t/tnt_a/sessions/ses_queued/turns/trn_ses_queued#${action}`);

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
  root = renderApp(apiOrigin, "/t/tnt_a/sessions");

  fireEvent.click(await screen.findByRole("button", { name: "Select sessions to archive" }, { timeout: 60_000 }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select queued start" }, { timeout: 60_000 }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select still heron" }));
  fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Archive 2" }));
  await screen.findByText("Archived 2 sessions. The transcripts stay readable.");
  await screen.findByText("Tumpel deleted the queued starts. Their prompts never ran.");
  await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
});
