import assert from "node:assert/strict";
import { test } from "node:test";
import { MCP_PATH } from "@tumpel/api/constants";
import type { Host, Persona } from "../src/api/port.ts";
import {
  activeHost,
  admissionBudgets,
  boxesThatFit,
  matchesSessionSearch,
  mcpUrl,
  offsetIsosOf,
  recordedPersonaName,
  soonestExpiry,
  turnStateLabel,
} from "../src/fleet.ts";

const host = (hostId: string, state: Host["state"]): Host => ({
  hostId,
  tenantId: "tnt_a",
  name: hostId,
  state,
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
  createdAt: 0,
  updatedAt: 0,
});

test("an enrolled host that is down still completes the host step", () => {
  assert.equal(activeHost([host("hst_down", "Offline")])?.hostId, "hst_down");
  assert.equal(activeHost([host("hst_new", "Enrolled")])?.hostId, "hst_new");
});

test("only revoked hosts leave the host step open", () => {
  assert.equal(activeHost([host("hst_gone", "Revoked")]), undefined);
  assert.equal(activeHost([]), undefined);
});

test("the connector URL is the API origin plus the MCP path", () => {
  assert.equal(mcpUrl("https://api.example.com"), `https://api.example.com${MCP_PATH}`);
  assert.equal(mcpUrl("https://api.other.example.com"), `https://api.other.example.com${MCP_PATH}`);
});

const usage = {
  loadAverage: 0.5,
  memoryAvailableMib: 20_000,
  diskBudgetMib: 394_357,
  diskHeldMib: 360_448,
  memoryBudgetMib: 36_130,
  memoryHeldMib: 34_816,
};

test("a supervisor before channel 43 admits against both bare budgets", () => {
  assert.deepEqual(
    admissionBudgets({
      memoryOversubscriptionPercent: 25,
      diskOversubscriptionPercent: 100,
      negotiatedChannelProtocol: 42,
      usage,
    }),
    { memory: { applied: false, budgetMib: 36_130 }, disk: { applied: false, budgetMib: 394_357 } },
  );
});

test("channel 43 applies the memory percentage but not the disk percentage", () => {
  assert.deepEqual(
    admissionBudgets({
      memoryOversubscriptionPercent: 25,
      diskOversubscriptionPercent: 100,
      negotiatedChannelProtocol: 43,
      usage,
    }),
    { memory: { applied: true, budgetMib: 45_162 }, disk: { applied: false, budgetMib: 394_357 } },
  );
});

test("channel 44 applies both percentages and keeps an explicit zero", () => {
  assert.deepEqual(
    admissionBudgets({
      memoryOversubscriptionPercent: 0,
      diskOversubscriptionPercent: 100,
      negotiatedChannelProtocol: 44,
      usage,
    }),
    { memory: { applied: true, budgetMib: 36_130 }, disk: { applied: true, budgetMib: 788_714 } },
  );
});

test("a draft percentage changes how many boxes fit in what the host holds", () => {
  const held = { ...usage, memoryHeldMib: 34_816, diskHeldMib: 360_448 };
  const stored = admissionBudgets({
    memoryOversubscriptionPercent: 0,
    diskOversubscriptionPercent: 0,
    negotiatedChannelProtocol: 44,
    usage: held,
  });
  const draft = admissionBudgets({
    memoryOversubscriptionPercent: 25,
    diskOversubscriptionPercent: 100,
    negotiatedChannelProtocol: 44,
    usage: held,
  });
  assert.deepEqual(
    [stored, draft].map(({ memory, disk }) => [
      boxesThatFit(memory, held.memoryHeldMib, 2048),
      boxesThatFit(memory, held.memoryHeldMib, 4096),
      boxesThatFit(disk, held.diskHeldMib, 32_768),
    ]),
    [
      [0, 0, 1],
      [5, 2, 13],
    ],
  );
});

test("a session search matches a name part in any case or a piece of the ID, and an unnamed session by ID", () => {
  const named = { sessionId: "b7b0a2d1-e289-4871-bf74-580468420203", name: "wise owl" };
  const capitalized = { sessionId: "b7b0a2d1-e289-4871-bf74-580468420203", name: "Wise Owl" };
  const unnamed = { sessionId: "0f3c9e10-1d2a-4b5c-8d7e-6f5a4b3c2d1e" };
  assert.deepEqual(
    ["", "  ", "OWL", "Wise Owl", "e289", "B7B0A2D1", "heron", "0f3c"].map((query) => [
      matchesSessionSearch(named, query),
      matchesSessionSearch(unnamed, query),
    ]),
    [
      [true, true],
      [true, true],
      [true, false],
      [true, false],
      [true, false],
      [true, false],
      [false, false],
      [false, true],
    ],
  );
  assert.deepEqual(
    ["owl", "OWL", "wise", "WISE OWL"].map((query) => matchesSessionSearch(capitalized, query)),
    [true, true, true, true],
  );
});

test("a local time maps to each instant it names, so the fall-back hour offers both offsets", () => {
  process.env.TZ = "Europe/Amsterdam";
  assert.deepEqual(offsetIsosOf("2026-12-13T07:00"), ["2026-12-13T07:00:00+01:00"]);
  assert.deepEqual(offsetIsosOf("2026-10-25T02:30"), ["2026-10-25T02:30:00+02:00", "2026-10-25T02:30:00+01:00"]);
  assert.deepEqual(offsetIsosOf("2026-03-29T02:30"), []);
  assert.deepEqual(offsetIsosOf("2026-10-25T02:30:30"), []);
  process.env.TZ = "Australia/Lord_Howe";
  assert.deepEqual(offsetIsosOf("2026-04-05T01:45"), ["2026-04-05T01:45:00+11:00", "2026-04-05T01:45:00+10:30"]);
  assert.deepEqual(offsetIsosOf("2026-04-05T02:15"), ["2026-04-05T02:15:00+10:30"]);
});

test("the soonest expiry reads subscription tokens and login files, not keys or variables", () => {
  const token = {
    kind: "SubscriptionToken",
    name: "CLAUDE_CODE_OAUTH_TOKEN",
    provider: "Anthropic",
    expiresAt: "2027-01-01T00:00:00+00:00",
    updatedAt: 0,
  } as const;
  const loginFile = {
    kind: "CredentialFile",
    name: "CODEX_AUTH_JSON",
    provider: "OpenAi",
    expiresAt: "2026-06-01T00:00:00+00:00",
    updatedAt: 0,
  } as const;
  const keys = [
    { kind: "Variable", name: "DEBUG", updatedAt: 0 },
    { kind: "ApiKey", name: "MISTRAL_API_KEY", provider: "Mistral", updatedAt: 0 },
    token,
    loginFile,
  ] as const;
  assert.equal(soonestExpiry(keys), "2026-06-01T00:00:00+00:00");
  assert.equal(
    soonestExpiry([loginFile, { ...token, expiresAt: "2026-01-01T00:00:00+00:00" }]),
    "2026-01-01T00:00:00+00:00",
  );
  assert.equal(soonestExpiry(keys.filter((key) => key.kind === "Variable" || key.kind === "ApiKey")), undefined);
});

test("a recorded persona reads its name, and one missing from the list reads Deleted persona", () => {
  const persona = (personaId: string, name: string): Persona => ({
    personaId,
    tenantId: "tnt_a",
    name,
    harness: "ClaudeCode",
    secretSetId: "sst_a",
    secretSetIds: ["sst_a"],
    connectorIds: [],
    toolIds: [],
    boxRetention: "Auto",
    tumpelMcp: false,
    files: [],
    createdAt: 1,
    updatedAt: 1,
  });
  const personas = [persona("prs_a", "Builder")];
  assert.equal(recordedPersonaName(personas, "prs_a"), "Builder");
  assert.equal(recordedPersonaName(personas, "prs_gone"), "Deleted persona");
  assert.equal(recordedPersonaName([], "prs_gone"), "Deleted persona");
});

test("an unrecognised turn state reads Unknown and a known turn state keeps its name", () => {
  assert.equal(turnStateLabel("Unrecognised"), "Unknown");
  assert.equal(turnStateLabel("Running"), "Running");
  assert.equal(turnStateLabel("Failed"), "Failed");
});
