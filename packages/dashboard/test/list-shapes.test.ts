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

const answer = (items: unknown[]): unknown => (shape === "Page" ? { items, nextCursor: null } : items);

before(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const body = url.pathname === "/v1/devices" ? answer(devices) : answer([session]);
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
