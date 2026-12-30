import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { sessionViewKey } from "../src/session-view.ts";
import type { TranscriptView } from "../src/transcript.ts";
import { turnTranscriptsKey } from "../src/transcript-queries.ts";
import {
  fireEvent,
  notifyManager,
  notifyUpdate,
  renderApp,
  renderAppWithClient,
  screen,
  unregisterDom,
  waitFor,
  within,
} from "./app.ts";
import { page, withoutPrompt } from "./page.ts";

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
  endpoint: "https://api.example.com",
  caller: { kind: "Person", principalId: "prn_a" },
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
  boxMemoryMib: 4096,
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
const archivedSession = {
  ...failedSession("ses_archived", "mild otter", "CreditExhausted", "Credit balance is too low."),
  state: "Archived",
};
const archivedWork = {
  subscriptionId: "sub_a",
  tenantId: "tnt_a",
  sessionId: "ses_archived",
  crewTags: [],
  events: ["QuestionAsked"],
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  expiresAt: "2027-12-01T12:00:00Z",
  goal: "The notes are written.",
  prompt: "Write the notes.",
  state: "Paused",
  reason: { kind: "ByRequest", message: "Which notes first?" },
  pausedAt: "2026-12-01T12:00:00Z",
  cursorEventId: 1,
  createdAt: 1,
  updatedAt: 1,
};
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

let controlPlane: Server;
let heldTranscript: { turnId: string; until: Promise<void> } | undefined;
let root: Root | undefined;
let listedSessions = [suspendedSession];
let queuedArchiveState = "Archived";
let refusedArchives: string[] = [];
let unknownArchives: string[] = [];
let bulkEditAnswered: Promise<void> | undefined;
let bulkEditFails = false;
const bulkEdits: { sessionIds: string[]; edit: unknown }[] = [];
const sentPrompts: string[] = [];
let sendAnswered: Promise<void> | undefined;
const suspendedTurnReads: string[] = [];
let suspendedTurns: object | undefined;
let evictedPromptFails = false;
let holdSuspendedView: (() => Promise<void>) | undefined;
let panelLists = {};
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
const otherSentTurn = { ...sentTurn, turnId: "trn_ses_suspended_other", prompt: "Someone else's prompt." };
const newSuspendedTurns = ["Newest prompt.", "New prompt."].map((prompt, index) => ({
  ...suspendedSession.lastTurn,
  turnId: `trn_ses_suspended_new_${index}`,
  prompt,
}));
const olderEvictedTurn = { ...evictedSession.lastTurn, turnId: "trn_ses_evicted_older", state: "Completed" };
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
    if (request.method === "POST" && /^\/v1\/sessions\/[^/]+\/turns$/.test(url.pathname)) {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", async () => {
        const parsed: unknown = JSON.parse(body);
        const prompt =
          typeof parsed === "object" && parsed !== null && "prompt" in parsed && typeof parsed.prompt === "string"
            ? parsed.prompt
            : "";
        sentPrompts.push(prompt);
        await sendAnswered;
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
    if (request.method === "POST" && url.pathname === "/v1/sessions/bulk-edit") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", async () => {
        const sent: { sessionIds: string[]; edit: unknown } = JSON.parse(body);
        bulkEdits.push(sent);
        await bulkEditAnswered;
        if (bulkEditFails) {
          request.socket.destroy();
          return;
        }
        const results = sent.sessionIds.map((sessionId) =>
          unknownArchives.includes(sessionId)
            ? { kind: "Deferred", sessionId }
            : refusedArchives.includes(sessionId)
              ? {
                  kind: "Refused",
                  sessionId,
                  problem: {
                    code: "SessionNotStopped",
                    title: "Session not stopped",
                    detail: `session ${sessionId} is Running`,
                    fix: "Wait until it stops",
                  },
                }
              : {
                  kind: "Edited",
                  sessionId,
                  session:
                    sessionId === "ses_queued"
                      ? { ...queuedSession, state: queuedArchiveState }
                      : session(sessionId, "still heron", "Archived", 11),
                },
        );
        reply(200, { results });
      });
      return;
    }
    if (url.pathname === "/v1/hosts") return reply(200, page([host]));
    if (url.pathname === "/v1/personas") return reply(200, page([persona]));
    if (url.pathname === "/v1/members") return reply(200, page([whoami.principal]));
    if (url.pathname === "/v1/triggers") return reply(200, page([]));
    if (url.pathname === "/v1/harnesses") return reply(200, page([compactHarness]));
    if (url.pathname === "/v1/sessions/ses_archived") return reply(200, archivedSession);
    if (url.pathname === "/v1/sessions/ses_archived/turns") {
      return reply(200, page([withoutPrompt(archivedSession.lastTurn)]));
    }
    if (url.pathname === "/v1/subscriptions") {
      return reply(200, page(url.searchParams.get("sessionId") === "ses_archived" ? [archivedWork] : []));
    }
    if (url.pathname === "/v1/subscriptions/sub_a") return reply(200, archivedWork);
    if (url.pathname === "/v1/events") {
      const question = { subscriptionId: "sub_a", sessionId: "ses_archived", question: "Which notes first?" };
      const asked = { event: "QuestionAsked", eventId: 2, tenantId: "tnt_a", createdAt: 1, ...question };
      return reply(200, { events: url.searchParams.get("afterEventId") === "1" ? [asked] : [], lastEventId: 2 });
    }
    if (url.pathname === "/v1/metrics") return reply(200, { metrics: [] });
    if (url.pathname === "/v1/sessions") {
      const start = Number(url.searchParams.get("after")?.split(":")[1] ?? 0);
      const end = start + Number(url.searchParams.get("limit"));
      const nextCursor = end < listedSessions.length ? `1:${end}` : null;
      return reply(200, { items: listedSessions.slice(start, end), nextCursor });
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
      url.pathname === "/v1/sessions/ses_evicted/transcript" ||
      url.pathname === "/v1/sessions/ses_archived/transcript"
    ) {
      return reply(200, { form: "Raw", sessionState: "Idle", lines: [], cursor: 0, finished: true });
    }
    if (/^\/v1\/turns\/[^/]+\/steers$/.test(url.pathname)) return reply(200, page([]));
    const latestSuspendedTurn = { ...suspendedSession.lastTurn, prompt: "Read this prompt from the turn." };
    if (url.pathname === "/v1/sessions/ses_suspended/turns") {
      suspendedTurnReads.push(`${url.searchParams.get("order")} after ${url.searchParams.get("after")}`);
      if (url.searchParams.get("after") === "sent") {
        return reply(200, {
          items: [otherSentTurn, suspendedSession.lastTurn].map((turn) => withoutPrompt(turn)),
          nextCursor: "older",
        });
      }
      if (url.searchParams.get("after") === "gap") {
        return reply(200, {
          items: [newSuspendedTurns[1], suspendedSession.lastTurn].map((turn) => withoutPrompt(turn ?? {})),
          nextCursor: "older",
        });
      }
      return reply(200, page([withoutPrompt(olderSuspendedTurn)]));
    }
    const turns = [
      latestSuspendedTurn,
      olderSuspendedTurn,
      otherSentTurn,
      ...newSuspendedTurns,
      olderEvictedTurn,
      queuedSession.lastTurn,
      unknownStateSession.lastTurn,
      unknownReasonSession.lastTurn,
      evictedSession.lastTurn,
      buildSession.lastTurn,
      archivedSession.lastTurn,
    ];
    const viewed = [
      suspendedSession,
      queuedSession,
      unknownStateSession,
      unknownReasonSession,
      evictedSession,
      buildSession,
      archivedSession,
    ].find(({ sessionId }) => url.pathname === `/v1/sessions/${sessionId}/view`);
    if (viewed !== undefined) {
      const latest = withoutPrompt(viewed.lastTurn);
      const isSuspended = viewed === suspendedSession;
      const view = {
        session: { ...viewed, lastTurn: latest },
        turns: (isSuspended && suspendedTurns) || {
          items: isSuspended && sentPrompts.length > 0 ? [sentTurn] : [latest],
          nextCursor: isSuspended ? (sentPrompts.length > 0 ? "sent" : "older") : null,
        },
        snapshots: page([]),
        credentialHandovers: page([]),
        stopFailures: page([]),
        triggers: page([]),
        ...panelLists,
      };
      if (!isSuspended || holdSuspendedView === undefined) return reply(200, view);
      return void holdSuspendedView().then(() => reply(200, view));
    }
    if (url.pathname === "/v1/turns/trn_ses_evicted" && evictedPromptFails) {
      return reply(400, {
        type: "about:blank",
        title: "The prompt read failed",
        status: 400,
        code: "InvalidRequest",
        detail: "The service failed.",
        fix: "Try again.",
      });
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
  suspendedTurnReads.length = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions?state=Suspended");

  const row = await screen.findByRole("link", { name: /wise owl/ }, { timeout: 60_000 });
  within(row).getByText("Suspended");
  fireEvent.click(row);
  await screen.findByText("Saved state.", undefined, { timeout: 10_000 });
  await screen.findByText("Read this prompt from the turn.", undefined, { timeout: 10_000 });
  assert.equal(screen.queryByText("An older prompt."), null);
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
  await screen.findByText("Someone else's prompt.", undefined, { timeout: 10_000 });
  screen.getByText("Continue.");
  screen.getByText("Read this prompt from the turn.");
  assert.deepEqual(suspendedTurnReads, ["CreatedDescending after older", "CreatedDescending after sent"]);
});

test("the earlier turns load while the session refreshes, and stay when new turns fill its first page", async (t) => {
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
    holdSuspendedView = undefined;
    suspendedTurns = undefined;
  });
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/sessions/ses_suspended");
  root = rendered.root;
  await waitFor(() => assert.ok(reachTop), { timeout: 10_000 });

  const received = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  holdSuspendedView = () => {
    received.resolve();
    return release.promise;
  };
  suspendedTurnReads.length = 0;
  const refreshed = rendered.client.invalidateQueries({ queryKey: sessionViewKey("tnt_a", "ses_suspended") });
  await received.promise;
  flushSync(() => reachTop?.());

  await screen.findByText("An older prompt.", undefined, { timeout: 10_000 });
  release.resolve();
  await refreshed;
  screen.getByText("An older prompt.");
  assert.deepEqual(suspendedTurnReads, ["CreatedDescending after older"]);

  suspendedTurns = { items: [withoutPrompt(newSuspendedTurns[0] ?? {})], nextCursor: "gap" };
  await rendered.client.invalidateQueries({ queryKey: sessionViewKey("tnt_a", "ses_suspended") });
  await screen.findByText("Newest prompt.", undefined, { timeout: 10_000 });
  assert.deepEqual(
    (await screen.findAllByText(/^(An older|Read this|New|Newest) prompt/)).map(({ textContent }) => textContent),
    ["An older prompt.", "Read this prompt from the turn.", "New prompt.", "Newest prompt."],
  );
  assert.deepEqual(suspendedTurnReads, ["CreatedDescending after older", "CreatedDescending after gap"]);
});

test("the details panel keeps the API's newest-first order of handovers and stop failures", async (t) => {
  root?.unmount();
  document.body.innerHTML = "";
  t.after(() => {
    panelLists = {};
  });
  const ids = { tenantId: "tnt_a", sessionId: "ses_suspended" };
  const handover = { ...ids, turnId: "trn_1", hostId: "hst_1", boxId: "box_1", repositoryCredentialSource: "None" };
  const failure = { ...ids, reason: "NotAnswered", failedAt: "2026-01-01T00:00:00Z" };
  panelLists = {
    credentialHandovers: page([
      { ...handover, credentialHandoverId: "chd_2", variableNames: ["NEW_TOKEN"], createdAt: 2 },
      { ...handover, credentialHandoverId: "chd_1", variableNames: ["OLD_TOKEN"], createdAt: 1 },
    ]),
    stopFailures: page([
      { ...failure, stopFailureId: "stf_2", detail: "New stop.", createdAt: 2 },
      { ...failure, stopFailureId: "stf_1", detail: "Old stop.", createdAt: 1 },
    ]),
  };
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

test("an archived session takes prompts again, and its paused work resumes without an answer", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [archivedSession];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_archived");

  await screen.findByText("The last turn stopped: the provider account has no credit left", undefined, {
    timeout: 10_000,
  });
  within(screen.getByRole("link", { name: /mild otter/ })).getByText("No credit left");
  screen.getByText("Add credit to the provider account, then try the same prompt again.");
  screen.getByRole("button", { name: "Try again" });
  screen.getByRole("textbox", { name: "Send the next prompt" });
  screen.getByText(/^This session is archived\. The next prompt starts it on a fresh box/);

  await screen.findByRole("button", { name: "Resume without an answer" }, { timeout: 10_000 });
  screen.getByText(/^The foreman is archived and no longer knows this question\./);
  assert.equal(screen.queryByRole("link", { name: "Answer" }), null);
});

test("a failed prompt read says so and leaves Try again ready, on a link to another turn", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  sentPrompts.length = 0;
  listedSessions = [evictedSession];
  evictedPromptFails = true;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_evicted/turns/trn_ses_evicted_older");

  fireEvent.click(await screen.findByRole("button", { name: "Try again" }, { timeout: 10_000 }));
  await screen.findByText("The prompt read failed", undefined, { timeout: 10_000 });
  assert.deepEqual(sentPrompts, []);

  evictedPromptFails = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => assert.deepEqual(sentPrompts, ["Fix the bug."]), { timeout: 10_000 });
  assert.equal(screen.queryByText("The prompt read failed"), null);
});

test("a draft is there again on a turn link, after another session and after a reload, until it is sent", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  sentPrompts.length = 0;
  listedSessions = [suspendedSession, evictedSession];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const box = () =>
    screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Send the next prompt" }, { timeout: 10_000 });
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_suspended");
  fireEvent.change(await box(), { target: { value: "Half a thought" } });

  fireEvent.click(screen.getByRole("button", { name: /Details/ }));
  const panel = within(await screen.findByRole("dialog", { name: "wise owl" }));
  fireEvent.click((await panel.findAllByRole("link", { name: /^Turn \d+$/ }, { timeout: 10_000 }))[0] as HTMLElement);
  await waitFor(() => assert.equal(screen.queryAllByRole("dialog").length, 0), { timeout: 10_000 });
  assert.equal((await box()).value, "Half a thought");

  fireEvent.click(screen.getByRole("link", { name: /calm egret/ }));
  await screen.findByRole("heading", { name: "calm egret" }, { timeout: 10_000 });
  assert.equal((await box()).value, "");

  root.unmount();
  document.body.innerHTML = "";
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_suspended");
  assert.equal((await box()).value, "Half a thought");
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(async () => assert.equal((await box()).value, ""), { timeout: 10_000 });
  assert.deepEqual(sentPrompts, ["Half a thought"]);
});

test("a browser that denies its storage keeps the text on a turn link and says that a reload loses it", async (t) => {
  root?.unmount();
  document.body.innerHTML = "";
  sentPrompts.length = 0;
  const { sessionStorage } = window;
  Object.defineProperty(window, "sessionStorage", {
    configurable: true,
    get: () => {
      throw new DOMException("Access is denied.", "SecurityError");
    },
  });
  t.after(() => {
    Object.defineProperty(window, "sessionStorage", { configurable: true, value: sessionStorage });
  });
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const box = () =>
    screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Send the next prompt" }, { timeout: 10_000 });
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_suspended");
  fireEvent.change(await box(), { target: { value: "Half a thought" } });
  await screen.findByText("This browser cannot save your text. Send it before you reload or close this page.");

  fireEvent.click(screen.getByRole("button", { name: /Details/ }));
  const panel = within(await screen.findByRole("dialog", { name: "wise owl" }));
  fireEvent.click((await panel.findAllByRole("link", { name: /^Turn \d+$/ }, { timeout: 10_000 }))[0] as HTMLElement);
  await waitFor(() => assert.equal(screen.queryAllByRole("dialog").length, 0), { timeout: 10_000 });
  assert.equal((await box()).value, "Half a thought");
});

test("an edit that no longer fits the storage stays in the box, beside the copy saved before it", async (t) => {
  root?.unmount();
  document.body.innerHTML = "";
  sentPrompts.length = 0;
  const { sessionStorage } = window;
  sessionStorage.setItem("tumpel.draft.ses_suspended", "Half a thought");
  const refuse = () => {
    throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
  };
  const full = new Proxy(sessionStorage, {
    get: (storage, key) => (key === "setItem" ? refuse : Reflect.get(storage, key)),
  });
  Object.defineProperty(window, "sessionStorage", { configurable: true, value: full });
  t.after(() => {
    Object.defineProperty(window, "sessionStorage", { configurable: true, value: sessionStorage });
    sessionStorage.clear();
  });
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_suspended");
  const box = await screen.findByRole<HTMLTextAreaElement>(
    "textbox",
    { name: "Send the next prompt" },
    { timeout: 10_000 },
  );
  assert.equal(box.value, "Half a thought");

  fireEvent.change(box, { target: { value: "Half a thought, and more" } });
  await screen.findByText("This browser cannot save your text. Send it before you reload or close this page.");
  assert.equal(box.value, "Half a thought, and more");
  assert.equal(sessionStorage.getItem("tumpel.draft.ses_suspended"), "Half a thought");
});

for (const { edit, typed } of [
  { edit: "a new line", typed: ["Go on.\n"] },
  { edit: "the same text typed again", typed: ["", "Go on."] },
]) {
  test(`${edit} while the prompt is on its way stays in the box and in the storage`, async (t) => {
    root?.unmount();
    document.body.innerHTML = "";
    sentPrompts.length = 0;
    const held = Promise.withResolvers<void>();
    sendAnswered = held.promise;
    t.after(() => {
      sendAnswered = undefined;
      window.sessionStorage.clear();
    });
    const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
    const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/sessions/ses_suspended");
    root = rendered.root;
    const box = await screen.findByRole<HTMLTextAreaElement>(
      "textbox",
      { name: "Send the next prompt" },
      { timeout: 10_000 },
    );
    fireEvent.change(box, { target: { value: "Go on." } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => assert.deepEqual(sentPrompts, ["Go on."]), { timeout: 10_000 });
    for (const value of typed) fireEvent.change(box, { target: { value } });

    held.resolve();
    await screen.findByText("Go on.", { ignore: "textarea" }, { timeout: 10_000 });
    await waitFor(() => assert.equal(rendered.client.isMutating(), 0), { timeout: 10_000 });
    assert.equal(box.value, typed.at(-1));
    assert.equal(window.sessionStorage.getItem("tumpel.draft.ses_suspended"), typed.at(-1));
  });
}

test("activity that arrives between two ticks of the page's clock reads now", async (t) => {
  t.after(() => {
    panelLists = {};
  });
  root?.unmount();
  document.body.innerHTML = "";
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  panelLists = { session: { ...suspendedSession, updatedAt: now } };
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/sessions/ses_suspended?panel=details");
  root = rendered.root;
  const panel = within(await screen.findByRole("dialog", { name: "wise owl" }, { timeout: 10_000 }));
  const activity = () => panel.getByText("Last activity").nextElementSibling?.textContent;
  assert.equal(activity(), "now");

  now += 45_000;
  panelLists = { session: { ...suspendedSession, name: "late owl", updatedAt: now } };
  await rendered.client.invalidateQueries({ queryKey: sessionViewKey("tnt_a", "ses_suspended") });
  await screen.findByRole("dialog", { name: "late owl" }, { timeout: 10_000 });
  assert.equal(activity(), "now");
});

test("an earlier failed turn says in plain words what happened, then the detail", async (t) => {
  t.after(() => {
    suspendedTurns = undefined;
  });
  const older = { ...olderSuspendedTurn, state: "Failed", detail: "It says why.", failedAt: "2026-12-01T12:00:00Z" };
  for (const { reason, text } of [
    { reason: "HarnessExited", text: "This turn ended early: the agent stopped. It says why." },
    { reason: "TurnTimedOut", text: "This turn ran out of time. It says why." },
    { reason: "HarnessOutOfMemory", text: "This turn ran out of memory. It says why." },
  ]) {
    root?.unmount();
    document.body.innerHTML = "";
    suspendedTurns = {
      items: [suspendedSession.lastTurn, { ...older, reason }].map((turn) => withoutPrompt(turn)),
      nextCursor: null,
    };
    const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
    root = renderApp(apiOrigin, "/t/tnt_a/sessions/ses_suspended/turns/trn_ses_suspended_older");
    await screen.findByText(text, undefined, { timeout: 10_000 });
  }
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
  await new Promise<void>((resolve) => notifyManager.schedule(() => flushSync(resolve)));
  screen.getByText("Loading the transcript...");

  release.resolve();
  await screen.findByText("Read this prompt from the turn.", undefined, { timeout: 10_000 });
});

test("stop and archive follow the response when a queued start began before confirmation", async () => {
  listedSessions = [queuedSession, stoppedSession];
  queuedArchiveState = "Archived";
  for (const { action, confirm, shown } of [
    { action: "stop", confirm: "Stop session", shown: "Saving the files, then stopping..." },
    {
      action: "archive",
      confirm: "Archive",
      shown: /^This session is archived\. The next prompt starts it on a fresh box/,
    },
  ] as const) {
    root?.unmount();
    document.body.innerHTML = "";
    const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
    root = renderApp(apiOrigin, `/t/tnt_a/sessions/ses_queued/turns/trn_ses_queued#${action}`);

    const dialog = await screen.findByRole("dialog", undefined, { timeout: 60_000 });
    fireEvent.click(within(dialog).getByRole("button", { name: confirm }));
    await screen.findByText(shown, undefined, { timeout: 10_000 });
    await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
    screen.getByRole("heading", { name: "queued start" });
    const messages = [...document.querySelectorAll("[data-sonner-toast]")].map(({ textContent }) => textContent);
    assert.deepEqual(
      messages.filter((text) => !text.startsWith("This dashboard may need an update")),
      [],
    );
  }
});

test("bulk archive closes without a message when every session is archived or deleted", async () => {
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
  listedSessions = [];
  fireEvent.click(within(dialog).getByRole("button", { name: "Archive 2" }));
  await waitFor(() => assert.equal(screen.queryAllByRole("dialog").length, 0));
  await screen.findByText("No sessions yet");
  assert.equal(screen.queryAllByText(/Archived 2 sessions/).length, 0);
});

test("bulk archive sends 120 sessions in three requests and shows the refused ones", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = Array.from({ length: 120 }, (_, index) => session(`ses_${index}`, "calm heron", "Idle", 10));
  const sessionIds = listedSessions.map(({ sessionId }) => sessionId);
  refusedArchives = ["ses_7", "ses_110"];
  bulkEdits.length = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions");

  fireEvent.click(await screen.findByRole("button", { name: "Select sessions to archive" }, { timeout: 60_000 }));
  for (const loaded of [50, 100]) {
    await waitFor(() => assert.equal(screen.getAllByRole("checkbox").length, loaded), { timeout: 10_000 });
    fireEvent.click(screen.getByText("Show more sessions"));
  }
  await waitFor(() => assert.equal(screen.getAllByRole("checkbox").length, 120), { timeout: 10_000 });
  fireEvent.click(screen.getByText("Select all"));
  await screen.findByText("120 selected");
  fireEvent.click(screen.getByText("Archive"));
  const dialog = within(await screen.findByRole("dialog", undefined, { timeout: 10_000 }));
  listedSessions = listedSessions.filter(({ sessionId }) => refusedArchives.includes(sessionId));
  fireEvent.click(dialog.getByRole("button", { name: "Archive 120" }));

  await dialog.findByText("2 of 120 sessions were not archived", undefined, { timeout: 10_000 });
  assert.deepEqual(
    dialog.getAllByRole("listitem").map(({ textContent }) => textContent),
    [
      "calm heron: session ses_7 is Running. Wait until it stops",
      "calm heron: session ses_110 is Running. Wait until it stops",
    ],
  );
  const edit = { kind: "Archive" };
  assert.deepEqual(bulkEdits, [
    { sessionIds: sessionIds.slice(0, 50), edit },
    { sessionIds: sessionIds.slice(50, 100), edit },
    { sessionIds: sessionIds.slice(100), edit },
  ]);
  await waitFor(() => assert.equal(screen.getAllByText("calm heron", { ignore: "[role=dialog] *" }).length, 2), {
    timeout: 10_000,
  });
});

test("cancelling a bulk archive sends no further batch and keeps the open sessions selected", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = Array.from({ length: 60 }, (_, index) => session(`ses_${index}`, "calm heron", "Idle", 10));
  refusedArchives = [];
  bulkEdits.length = 0;
  const held = Promise.withResolvers<void>();
  bulkEditAnswered = held.promise;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions");

  fireEvent.click(await screen.findByRole("button", { name: "Select sessions to archive" }, { timeout: 60_000 }));
  fireEvent.click(await screen.findByText("Show more sessions", undefined, { timeout: 10_000 }));
  await waitFor(() => assert.equal(screen.getAllByRole("checkbox").length, 60), { timeout: 10_000 });
  fireEvent.click(screen.getByText("Select all"));
  await screen.findByText("60 selected");
  fireEvent.click(screen.getByText("Archive"));
  const dialog = within(await screen.findByRole("dialog", undefined, { timeout: 10_000 }));
  fireEvent.click(dialog.getByRole("button", { name: "Archive 60" }));
  await waitFor(() => assert.equal(bulkEdits.length, 1));
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  await dialog.findByRole("button", { name: "Stopping..." });
  listedSessions = listedSessions.slice(50);
  held.resolve();

  await waitFor(() => assert.equal(screen.queryAllByRole("dialog").length, 0), { timeout: 10_000 });
  await screen.findByText("10 selected", undefined, { timeout: 10_000 });
  assert.equal(bulkEdits.length, 1);
});

test("a bulk archive that lost its answer keeps its error when the refreshed list is empty", async () => {
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [session("ses_0", "calm heron", "Idle", 10), session("ses_1", "calm heron", "Idle", 10)];
  bulkEditFails = true;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions");

  fireEvent.click(await screen.findByRole("button", { name: "Select sessions to archive" }, { timeout: 60_000 }));
  await waitFor(() => assert.equal(screen.getAllByRole("checkbox").length, 2), { timeout: 10_000 });
  fireEvent.click(screen.getByText("Select all"));
  await screen.findByText("2 selected");
  fireEvent.click(screen.getByText("Archive"));
  const dialog = within(await screen.findByRole("dialog", undefined, { timeout: 10_000 }));
  listedSessions = [];
  fireEvent.click(dialog.getByRole("button", { name: "Archive 2" }));

  await waitFor(() => assert.equal(screen.queryAllByText("calm heron").length, 0), { timeout: 10_000 });
  const shown = within(screen.getByRole("dialog"));
  shown.getByText("The control plane did not answer");
  shown.getByText(/Some of these sessions may already be archived\. Close this and check the list/);
  assert.equal(shown.queryByText(/were not sent/), null);
  fireEvent.click(shown.getByText("Close", { selector: "button" }));
  await screen.findByText("No sessions yet");
});

test("a bulk archive outcome this version does not know is never counted as archived", async () => {
  const unrecognised: unknown[] = [];
  root?.unmount();
  document.body.innerHTML = "";
  listedSessions = [session("ses_0", "calm heron", "Idle", 10), session("ses_1", "calm heron", "Idle", 10)];
  bulkEditFails = false;
  unknownArchives = ["ses_1"];
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/sessions", (values) => unrecognised.push(...values));

  fireEvent.click(await screen.findByRole("button", { name: "Select sessions to archive" }, { timeout: 60_000 }));
  await waitFor(() => assert.equal(screen.getAllByRole("checkbox").length, 2), { timeout: 10_000 });
  fireEvent.click(screen.getByText("Select all"));
  await screen.findByText("2 selected");
  fireEvent.click(screen.getByText("Archive"));
  const dialog = within(await screen.findByRole("dialog", undefined, { timeout: 10_000 }));
  listedSessions = listedSessions.slice(1);
  fireEvent.click(dialog.getByRole("button", { name: "Archive 2" }));

  await dialog.findByText("1 of 2 sessions may not be archived", undefined, { timeout: 10_000 });
  assert.deepEqual(unrecognised, ["Deferred"]);
  await screen.findByText("1 selected", undefined, { timeout: 10_000 });
});
