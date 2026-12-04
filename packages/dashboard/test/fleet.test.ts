import assert from "node:assert/strict";
import { test } from "node:test";
import { MCP_PATH } from "@tumpel/api/constants";
import type { Host } from "../src/api/port.ts";
import { activeHost, admissionBudget, mcpUrl } from "../src/fleet.ts";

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

test("an admission budget applies its percentage from the first channel that supports it", () => {
  assert.deepEqual(admissionBudget(36_130, 25, 43, 43), { applied: true, budgetMib: 45_162 });
  assert.deepEqual(admissionBudget(36_130, 25, 42, 43), { applied: false, budgetMib: 36_130 });
  assert.deepEqual(admissionBudget(394_357, 100, 44, 44), { applied: true, budgetMib: 788_714 });
  assert.deepEqual(admissionBudget(394_357, 0, 44, 44), { applied: true, budgetMib: 394_357 });
});
