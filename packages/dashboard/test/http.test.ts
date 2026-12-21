import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, type TestContext, test } from "node:test";
import { createHttpApi } from "../src/api/http.ts";
import { failureOf } from "../src/api/port.ts";
import { updateNotice, wordingOf } from "../src/api/wording.ts";
import { knownPersona, knownSecretSet } from "../src/fleet.ts";
import { EMPTY_TRANSCRIPT, mergePage } from "../src/transcript.ts";
import { eventLabel, filterSummary, knownTrigger } from "../src/triggers.ts";
import { renderApp, screen, unregisterDom } from "./app.ts";

let server: Server;
let origin: string;
let notices: string[] = [];

const apiWithNotices = () => {
  notices = [];
  return createHttpApi(
    origin,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => notices.push(updateNotice(unrecognised).detail),
  );
};

const answering = async (t: TestContext, body: unknown) => {
  const older = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => older.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => older.close(() => resolve())));
  notices = [];
  return createHttpApi(
    `http://127.0.0.1:${(older.address() as AddressInfo).port}`,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => notices.push(updateNotice(unrecognised).detail),
  );
};

const NOTICE = "The service sent something this version does not recognise:";

const event = (fields: Record<string, unknown>) => ({ tenantId: "tenant-a", createdAt: 1, ...fields });
const prebuildRepository = "https://github.com/owner/control-plane-prebuild";
const listCursor = "next+page/=";
const latestStates: (string | null)[] = [];
const turnOrders: (string | null)[] = [];
const turnSummary = (turnId: string, createdAt: number) => ({
  turnId,
  tenantId: "tenant-a",
  sessionId: "ses_paged",
  boxId: "box_1",
  state: "Completed",
  lineCount: 1,
  createdAt,
  updatedAt: createdAt,
});

before(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const after = url.searchParams.get("after");
    if (url.pathname === "/v1/secret-sets" && (after === null || after === listCursor)) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          items: [
            {
              secretSetId: after === null ? "sst_first" : "sst_second",
              tenantId: "tnt_a",
              name: after === null ? "first" : "second",
              keys: [{ kind: after === null ? "Variable" : "KindFromANewerControlPlane", name: "KEY", updatedAt: 1 }],
              createdAt: 1,
              updatedAt: 1,
            },
          ],
          nextCursor: after === null ? listCursor : null,
        }),
      );
      return;
    }
    if (request.url === "/v1/secret-sets/sst_newer") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          secretSetId: "sst_newer",
          tenantId: "tenant-a",
          name: "newer",
          keys: [
            { kind: "Variable", name: "NPM_TOKEN", updatedAt: 1 },
            { kind: "KindFromANewerControlPlane", name: "NEWER", updatedAt: 1 },
          ],
          createdAt: 1,
          updatedAt: 1,
        }),
      );
      return;
    }
    if (request.url === "/v1/personas/per_newer") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          personaId: "per_newer",
          tenantId: "tenant-a",
          name: "newer",
          harness: "ClaudeCode",
          secretSetId: "sst_newer",
          secretSetIds: ["sst_newer"],
          connectorIds: [],
          toolIds: [],
          boxRetention: "Auto",
          sessionLifecycle: {},
          resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
          tumpelMcp: true,
          files: [
            {
              source: "Inline",
              path: "CLAUDE.md",
              mediaType: "text/markdown",
              content: "",
              digest: "0".repeat(64),
              sizeBytes: 0,
              createdAt: 1,
              updatedAt: 1,
            },
            { source: "SourceFromANewerControlPlane", path: "NEWER.md", createdAt: 1, updatedAt: 1 },
          ],
          createdAt: 1,
          updatedAt: 1,
        }),
      );
      return;
    }
    const newerTrigger = {
      "/v1/triggers/trg_newer_kind": { kind: "KindFromANewerControlPlane", event: "push", conditions: [] },
      "/v1/triggers/trg_newer_event": { kind: "GitHub", event: "EventFromANewerControlPlane", conditions: [] },
    }[request.url ?? ""];
    if (newerTrigger !== undefined) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          triggerId: request.url?.slice("/v1/triggers/".length),
          tenantId: "tenant-a",
          name: "newer",
          source: newerTrigger,
          personaId: "per_1",
          model: "claude-opus-5-5",
          prompt: "Review {{sha}}.",
          principalId: "prn_1",
          createdAt: 1,
          updatedAt: 1,
        }),
      );
      return;
    }
    if (url.pathname === "/v1/sessions/ses_paged/turns") {
      turnOrders.push(url.searchParams.get("order"));
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify(
          after === null
            ? { items: [turnSummary("trn_first", 1)], nextCursor: listCursor }
            : { items: [turnSummary("trn_latest", 2)], nextCursor: null },
        ),
      );
      return;
    }
    if (url.pathname === "/v1/turns/trn_latest") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ...turnSummary("trn_latest", 2), prompt: "Ship the latest turn." }));
      return;
    }
    if (url.pathname === "/v1/triggers") {
      const trigger = (triggerId: string, event: string, fields: Record<string, unknown>) => ({
        triggerId,
        tenantId: "tenant-a",
        name: triggerId,
        source: { kind: "GitHub", event, conditions: [{ field: "action", values: ["completed"] }] },
        personaId: "per_1",
        model: "claude-opus-5-5",
        principalId: "prn_1",
        createdAt: 1,
        updatedAt: 1,
        ...fields,
      });
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify(
          after === listCursor
            ? { items: [trigger("trg_review", "pull_request_review", {})], nextCursor: null }
            : {
                items: [
                  trigger("trg_suite", "check_suite", { sessionId: "ses_foreman" }),
                  trigger("trg_newer", "EventFromANewerControlPlane", { sessionId: "ses_foreman" }),
                ],
                nextCursor: listCursor,
              },
        ),
      );
      return;
    }
    if (request.url === "/v1/whoami") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Free", createdAt: 1, updatedAt: 1 },
          principal: {
            principalId: "prn_a",
            tenantId: "tnt_a",
            email: "user@example.com",
            role: "Owner",
            createdAt: 1,
            updatedAt: 1,
          },
        }),
      );
      return;
    }
    if (request.method === "GET" && request.url === "/v1/personas") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ items: [], nextCursor: null }));
      return;
    }
    if (url.pathname === "/v1/prebuilds/latest") latestStates.push(url.searchParams.get("state"));
    if (
      (url.pathname === "/v1/prebuilds/latest" ||
        (url.pathname === "/v1/prebuilds" && url.searchParams.get("repository") === prebuildRepository)) &&
      (after === null || after === listCursor)
    ) {
      response.writeHead(200, { "content-type": "application/json" });
      const prebuild = {
        prebuildId: "pbd_control_plane",
        tenantId: "tnt_a",
        personaId: "per_1",
        repository: prebuildRepository,
        inputDigest: "3f".repeat(32),
        guestImageDigest: "7c".repeat(32),
        configSource: "RepositoryFile",
        status: { state: "Building" },
        startedAt: "2026-11-15T13:02:00Z",
        logUrl: "https://api.example.com/v1/sessions/ses_prebuild/transcript",
        startedBy: { kind: "Person", principalId: "prn_1" },
        createdAt: Date.parse("2026-11-15T13:02:00Z"),
        updatedAt: Date.parse("2026-11-15T13:02:00Z"),
        fieldFromANewerControlPlane: "ignored",
      };
      response.end(
        JSON.stringify({
          items: [
            after === null
              ? prebuild
              : {
                  ...prebuild,
                  prebuildId: "pbd_second_page",
                  repository:
                    url.pathname === "/v1/prebuilds/latest" ? "https://github.com/owner/second" : prebuild.repository,
                },
          ],
          nextCursor: after === null ? listCursor : null,
        }),
      );
      return;
    }
    if (request.url === "/v1/events?afterEventId=1") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          events: [
            event({
              event: "SubscriptionPaused",
              eventId: 2,
              subscriptionId: "sub_1",
              sessionId: "ses_1",
              reason: { kind: "PauseReasonFromANewerControlPlane" },
            }),
            event({ event: "EventFromANewerControlPlane", eventId: 3 }),
          ],
          lastEventId: 3,
        }),
      );
      return;
    }
    if (request.method === "POST" && request.url === "/v1/personas") {
      response.writeHead(500, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          code: "ProblemFromANewerControlPlane",
          title: "Unexpected fault",
          detail: "the control plane met an unexpected Error while it served this request",
          fix: "Read the resource before you send a write again",
        }),
      );
      return;
    }
    if (request.url?.startsWith("/v1/events")) {
      response.writeHead(410, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          code: "EventCursorExpired",
          title: "Event cursor expired",
          detail: "The event cursor expired.",
          fix: "Read the current state, then read events from its event id.",
          oldestEventId: 50,
        }),
      );
      return;
    }
    if (request.url?.startsWith("/v1/sessions")) {
      const session = (sessionId: string, lastTurn: Record<string, unknown>) => ({
        sessionId,
        tenantId: "tenant-a",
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
        state: "Idle",
        lastTurnId: "trn_1",
        lastTurnState: lastTurn.state,
        lastTurnAt: "2026-11-21T12:00:00Z",
        lastTurn: {
          turnId: "trn_1",
          tenantId: "tenant-a",
          sessionId,
          boxId: "box_1",
          prompt: "Fix the bug.",
          lineCount: 3,
          createdAt: 1,
          updatedAt: 2,
          ...lastTurn,
        },
        boxRetention: "Auto",
        createdAt: 1,
        updatedAt: 2,
      });
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          items: [
            { ...session("ses_known", { state: "Completed" }), state: "StateFromANewerControlPlane" },
            session("ses_host_dropped", {
              state: "Failed",
              reason: "HostDropped",
              detail: "The host disconnected while the turn was running.",
              failedAt: "2026-11-21T12:00:00Z",
            }),
            session("ses_newer", {
              state: "Failed",
              reason: "ReasonFromANewerControlPlane",
              detail: "The control plane knows a reason this dashboard does not.",
              failedAt: "2026-11-21T12:00:00Z",
            }),
          ],
          nextCursor: null,
        }),
      );
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        app: { state: "Ready", appSlug: "example" },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await unregisterDom();
});

test("latest prebuild pages keep rows without a provider and extra fields raise no notice", async () => {
  const api = apiWithNotices();
  const prebuilds = await api.listLatestPrebuilds();
  assert.deepEqual(
    prebuilds.map(({ prebuildId, repository, status }) => [prebuildId, repository, status.state]),
    [
      ["pbd_control_plane", prebuildRepository, "Building"],
      ["pbd_second_page", "https://github.com/owner/second", "Building"],
    ],
  );
  assert.deepEqual(notices, []);
});

test("a latest prebuild state filter goes to the server on every page", async () => {
  latestStates.length = 0;
  await apiWithNotices().listLatestPrebuilds("Failed");
  await apiWithNotices().listLatestPrebuilds();
  assert.deepEqual(latestStates, ["Failed", "Failed", null, null]);
});

test("prebuild history keeps the repository filter when it reads the next page", async () => {
  const prebuilds = await apiWithNotices().listPrebuilds(prebuildRepository);
  assert.deepEqual(
    prebuilds.map(({ prebuildId, repository }) => [prebuildId, repository]),
    [
      ["pbd_control_plane", prebuildRepository],
      ["pbd_second_page", prebuildRepository],
    ],
  );
});

test("secret set pages keep known fields and report an unrecognised key on a later page", async () => {
  const sets = await apiWithNotices().listSecretSets();
  assert.deepEqual(
    sets.map(({ secretSetId, keys }) => [secretSetId, keys.map(({ kind }) => kind)]),
    [
      ["sst_first", ["Variable"]],
      ["sst_second", ["Unrecognised"]],
    ],
  );
  assert.deepEqual(notices, [`${NOTICE} "KindFromANewerControlPlane".`]);
});

test("the prebuild route renders a provider-free row without an out-of-step message", async (t) => {
  const root = renderApp(origin, "/t/tnt_a/prebuilds");
  t.after(() => root.unmount());

  const repository = await screen.findByRole("button", { name: "owner/control-plane-prebuild" }, { timeout: 10_000 });
  assert.match(repository.closest("tr")?.textContent ?? "", /Building/);
  assert.equal(screen.queryByText(/out of step/), null);
});

test("an answer missing a field becomes a named out-of-step problem", async () => {
  const api = apiWithNotices();
  const error = await api.getGitHubConnection().then(
    () => assert.fail("the answer without tenantId parsed"),
    (rejection: unknown) => rejection,
  );
  assert.deepEqual(wordingOf(failureOf(error)), {
    title: "The dashboard and the API are out of step on GitHubConnections_get",
    detail: "The GitHubConnections_get answer does not match what this dashboard expects at tenantId.",
    fix: "Reload; if it stays, the deploy is still rolling.",
  });
});

test("a problem with a code from a newer control plane keeps its detail and fix and raises the notice", async () => {
  const api = apiWithNotices();
  const error = await api
    .createPersona({ name: "rejected", harness: "ClaudeCode", secretSetId: "sst_a", connectorIds: [] })
    .then(
      () => assert.fail("the faulted create succeeded"),
      (rejection: unknown) => rejection,
    );
  const wording = wordingOf(failureOf(error));
  assert.equal(wording.title, "Unexpected fault");
  assert.equal(wording.detail, "the control plane met an unexpected Error while it served this request");
  assert.equal(wording.fix, "Read the resource before you send a write again");
  assert.deepEqual(notices, [`${NOTICE} "ProblemFromANewerControlPlane".`]);
});

test("an expired event cursor keeps its oldest event id", async () => {
  const api = apiWithNotices();
  const error = await api.listEvents({ afterEventId: 0 }).then(
    () => assert.fail("the expired cursor succeeded"),
    (rejection: unknown) => rejection,
  );
  const failure = failureOf(error);
  assert.equal(
    failure.kind === "Problem" && "oldestEventId" in failure.problem ? failure.problem.oldestEventId : null,
    50,
  );
});

test("a session list keeps its IDs and names an unknown state and failure reason in one notice", async () => {
  const api = apiWithNotices();
  const { items: sessions, nextCursor } = await api.listSessions({});
  assert.equal(nextCursor, null);
  assert.deepEqual(
    sessions.map((session) => [
      session.sessionId,
      session.state,
      session.lastTurn.state === "Failed" ? session.lastTurn.reason : session.lastTurn.state,
    ]),
    [
      ["ses_known", "Unrecognised", "Completed"],
      ["ses_host_dropped", "Idle", "HostDropped"],
      ["ses_newer", "Idle", "Unrecognised"],
    ],
  );
  assert.deepEqual(notices, [`${NOTICE} "StateFromANewerControlPlane", "ReasonFromANewerControlPlane".`]);
});

test("an event page keeps its IDs and names an unknown pause reason and event type", async () => {
  const api = apiWithNotices();
  const page = await api.listEvents({ afterEventId: 1 });
  assert.deepEqual(
    page.events.map((listed) => [listed.eventId, listed.event]),
    [
      [2, "SubscriptionPaused"],
      [3, "Unrecognised"],
    ],
  );
  assert.deepEqual(notices, [`${NOTICE} "PauseReasonFromANewerControlPlane", "EventFromANewerControlPlane".`]);
});

test("a secret set, persona or trigger holding an unknown member offers no save", async () => {
  const api = apiWithNotices();
  const secretSet = await api.getSecretSet("sst_newer");
  const persona = await api.getPersona("per_newer");
  const triggers = [await api.getTrigger("trg_newer_kind"), await api.getTrigger("trg_newer_event")];
  assert.deepEqual(
    [secretSet.secretSetId, persona.personaId, knownSecretSet(secretSet), knownPersona(persona)],
    ["sst_newer", "per_newer", null, null],
  );
  assert.deepEqual(
    triggers.map((trigger) => [trigger.triggerId, knownTrigger(trigger)]),
    [
      ["trg_newer_kind", null],
      ["trg_newer_event", null],
    ],
  );
  assert.deepEqual(notices, [
    `${NOTICE} "KindFromANewerControlPlane".`,
    `${NOTICE} "SourceFromANewerControlPlane".`,
    `${NOTICE} "KindFromANewerControlPlane".`,
    `${NOTICE} "EventFromANewerControlPlane".`,
  ]);
  const known = { ...secretSet, keys: secretSet.keys.filter((key) => key.kind !== "Unrecognised") };
  assert.deepEqual(knownSecretSet(known)?.keys, [{ kind: "Variable", name: "NPM_TOKEN", updatedAt: 1 }]);
});

test("a paged trigger list holding an unknown event shows the update notice and keeps the known triggers of every page", async () => {
  const api = apiWithNotices();
  const triggers = await api.listTriggers();
  assert.deepEqual(
    triggers.map((trigger) => [
      trigger.triggerId,
      eventLabel(trigger.source),
      filterSummary(trigger.source),
      trigger.sessionId,
      knownTrigger(trigger) === null,
    ]),
    [
      ["trg_suite", "check_suite", "Action completed", "ses_foreman", false],
      ["trg_newer", "Unknown", "Unknown", "ses_foreman", true],
      ["trg_review", "pull_request_review", "Action completed", undefined, false],
    ],
  );
  assert.deepEqual(notices, [`${NOTICE} "EventFromANewerControlPlane".`]);
});

test("turns read every summary page oldest first and the latest prompt from its detail", async () => {
  const api = apiWithNotices();
  const turns = await api.listTurns("ses_paged");
  assert.deepEqual(
    turns.map((turn) => turn.turnId),
    ["trn_first", "trn_latest"],
  );
  assert.deepEqual(turnOrders, ["CreatedAscending", "CreatedAscending"]);
  const latest = turns.at(-1);
  assert.ok(latest !== undefined);
  assert.equal((await api.getTurn(latest.turnId)).prompt, "Ship the latest turn.");
  assert.deepEqual(notices, []);
});

test("a bare turn array over a page long from an older control plane loads every turn", async (t) => {
  const count = 101;
  const api = await answering(
    t,
    Array.from({ length: count }, (_, index) => ({ ...turnSummary(`trn_older_${index}`, index), prompt: "Older." })),
  );
  const turns = await api.listTurns("ses_older");
  assert.equal(turns.length, count);
  assert.equal(turns.at(-1)?.turnId, `trn_older_${count - 1}`);
  assert.deepEqual(notices, []);
});

test("a bare persona array from an older control plane loads its files without a media type", async (t) => {
  const api = await answering(t, [
    {
      personaId: "per_older",
      tenantId: "tenant-a",
      name: "older",
      harness: "ClaudeCode",
      secretSetId: "sst_older",
      secretSetIds: ["sst_older"],
      connectorIds: [],
      toolIds: [],
      boxRetention: "Auto",
      tumpelMcp: true,
      files: [
        {
          source: "Inline",
          path: "CLAUDE.md",
          content: "",
          digest: "0".repeat(64),
          sizeBytes: 0,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    },
  ]);
  const personas = await api.listPersonas();
  assert.deepEqual(
    personas.map(({ personaId, files }) => [personaId, files.map(({ path, mediaType }) => [path, mediaType])]),
    [["per_older", [["CLAUDE.md", null]]]],
  );
  assert.deepEqual(notices, []);
});

test("an older control plane prebuild page loads on both lists without a starter", async (t) => {
  const api = await answering(t, {
    items: [
      {
        prebuildId: "pbd_older",
        tenantId: "tnt_a",
        personaId: "per_1",
        repository: prebuildRepository,
        inputDigest: "3f".repeat(32),
        guestImageDigest: "7c".repeat(32),
        configSource: "RepositoryFile",
        status: { state: "Building" },
        startedAt: "2026-11-15T13:02:00Z",
        logUrl: "https://api.example.com/v1/sessions/ses_prebuild/transcript",
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    nextCursor: null,
  });
  const lists = [await api.listLatestPrebuilds(), await api.listPrebuilds(prebuildRepository)];
  assert.deepEqual(
    lists.map((prebuilds) => prebuilds.map(({ prebuildId, startedBy }) => [prebuildId, startedBy])),
    [[["pbd_older", null]], [["pbd_older", null]]],
  );
  assert.deepEqual(notices, []);
});

test("a transcript page of an unrecognised form stops reads but leaves the turn unfinished", () => {
  const view = mergePage(EMPTY_TRANSCRIPT, { form: "Unrecognised" });
  assert.deepEqual([view.finished, view.unrecognised], [false, true]);
});
