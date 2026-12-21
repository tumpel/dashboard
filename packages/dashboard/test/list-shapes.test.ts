import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createHttpApi } from "../src/api/http.ts";

let server: Server;
let origin: string;
let shape: "Page" | "Array" = "Page";
const notices: unknown[][] = [];

const devices = [
  { deviceId: "dev_1", tenantId: "tnt_a", principalId: "prn_1", name: "laptop", createdAt: 1, lastUsedAt: 2 },
  { deviceId: "dev_2", tenantId: "tnt_a", principalId: "prn_1", name: "phone", createdAt: 3, lastUsedAt: 4 },
];

const session = {
  sessionId: "ses_1",
  tenantId: "tnt_a",
  principalId: "prn_1",
  hostId: "hst_1",
  boxId: "box_1",
  personaId: "per_1",
  repository: "https://github.com/owner/repo",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_1" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "a-model",
  state: "Idle",
  lastTurnId: "trn_1",
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-20T12:00:00Z",
  lastTurn: {
    turnId: "trn_1",
    tenantId: "tnt_a",
    sessionId: "ses_1",
    boxId: "box_1",
    prompt: "Fix it.",
    state: "Completed",
    lineCount: 1,
    createdAt: 1,
    updatedAt: 2,
  },
  boxRetention: "Warm",
  createdAt: 1,
  updatedAt: 2,
  next: { step: "Suspend", dueAt: "2026-12-20T12:05:00Z" },
};

const answer = (items: unknown[]): unknown =>
  shape === "Page" ? { items: items.slice(0, 100), nextCursor: null } : items;

const turns = Array.from({ length: 101 }, (_, index) => ({
  turnId: `trn_${index + 1}`,
  tenantId: "tnt_a",
  sessionId: "ses_1",
  boxId: "box_1",
  state: "Completed",
  lineCount: 1,
  createdAt: index + 1,
  updatedAt: index + 2,
}));

const legacyPersona = {
  personaId: "prs_1",
  tenantId: "tnt_a",
  name: "Reviewer",
  harness: "ClaudeCode",
  secretSetId: "sst_1",
  secretSetIds: ["sst_1"],
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  tumpelMcp: false,
  files: [
    {
      source: "Inline",
      path: "CLAUDE.md",
      content: "aGk=",
      digest: "0".repeat(64),
      sizeBytes: 2,
      createdAt: 1,
      updatedAt: 1,
    },
  ],
  createdAt: 1,
  updatedAt: 2,
};

const prebuild = {
  prebuildId: "pbd_1",
  tenantId: "tnt_a",
  personaId: "prs_1",
  repository: "https://github.com/owner/repo",
  inputDigest: "3f".repeat(32),
  guestImageDigest: "7c".repeat(32),
  configSource: "RepositoryFile",
  status: { state: "Building" },
  startedAt: "2026-12-20T12:00:00Z",
  logUrl: "https://api.example.com/log",
  createdAt: 1,
  updatedAt: 2,
};

let starter = false;
const withStarter = (item: typeof prebuild): unknown =>
  starter ? { ...item, startedBy: { kind: "Person", principalId: "prn_1" } } : item;

before(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const routes: Record<string, unknown> = {
      "/v1/devices": answer(devices),
      "/v1/sessions/ses_1/turns": answer(turns),
      "/v1/personas": answer([legacyPersona]),
      "/v1/prebuilds/latest": answer([withStarter(prebuild)]),
    };
    if (request.method === "POST" && url.pathname === "/v1/prebuilds") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(withStarter(prebuild)));
      return;
    }
    const body = routes[url.pathname] ?? answer([session]);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

for (const answered of ["Page", "Array"] as const) {
  test(`a ${answered === "Page" ? "page object" : "bare array"} reads as the same device and session lists`, async () => {
    shape = answered;
    const api = createHttpApi(
      origin,
      "tnt_a",
      async () => ({ kind: "Token", token: "token" }),
      (unrecognised) => notices.push(unrecognised),
    );
    const found = await api.listDevices();
    assert.deepEqual(
      found.map((device) => device.deviceId),
      ["dev_1", "dev_2"],
    );
    const sessions = await api.listSessions({});
    assert.deepEqual(
      sessions.items.map((item) => [item.sessionId, item.state === "Idle" ? item.next?.step : undefined]),
      [["ses_1", "Suspend"]],
    );
    assert.equal(sessions.nextCursor, null);
    assert.deepEqual(notices, []);
  });
}

test("a bare array of 101 turns reads every turn in order", async () => {
  shape = "Array";
  const found = await createHttpApi(
    origin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    () => undefined,
  ).listTurns("ses_1");
  assert.deepEqual(
    found.map((turn) => turn.turnId),
    turns.map((turn) => turn.turnId),
  );
});

test("a bare array of personas with a file that lacks mediaType still reads", async () => {
  shape = "Array";
  const found = await createHttpApi(
    origin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    () => undefined,
  ).listPersonas();
  assert.deepEqual(
    found.map((persona) => [persona.personaId, persona.files.map((file) => file.path)]),
    [["prs_1", ["CLAUDE.md"]]],
  );
});

for (const sent of [false, true]) {
  test(`prebuilds read and start when the server ${sent ? "sends" : "omits"} startedBy`, async () => {
    shape = "Page";
    starter = sent;
    const api = createHttpApi(
      origin,
      "tnt_a",
      async () => ({ kind: "Token", token: "token" }),
      () => undefined,
    );
    const latest = await api.listLatestPrebuilds();
    assert.deepEqual(
      latest.map((item) => [item.prebuildId, item.startedBy?.kind]),
      [["pbd_1", sent ? "Person" : undefined]],
    );
    const started = await api.startPrebuild({ repository: prebuild.repository, personaId: "prs_1" });
    assert.equal(started.prebuildId, "pbd_1");
  });
}
