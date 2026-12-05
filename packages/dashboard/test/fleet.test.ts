import assert from "node:assert/strict";
import { test } from "node:test";
import { MCP_PATH } from "@tumpel/api/constants";
import type { Host } from "../src/api/port.ts";
import { activeHost, admissionBudgets, boxesThatFit, hostPatchOf, mcpUrl } from "../src/fleet.ts";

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

test("a host patch carries only the changed fields and keeps an explicit zero", () => {
  const stored = { name: "host-a", memoryOversubscriptionPercent: 25, diskOversubscriptionPercent: 100 };
  assert.deepEqual(hostPatchOf(stored, stored), {});
  assert.deepEqual(hostPatchOf(stored, { ...stored, memoryOversubscriptionPercent: 0 }), {
    memoryOversubscriptionPercent: 0,
  });
  assert.deepEqual(
    hostPatchOf(stored, { name: "host-b", memoryOversubscriptionPercent: 25, diskOversubscriptionPercent: 300 }),
    {
      name: "host-b",
      diskOversubscriptionPercent: 300,
    },
  );
});
