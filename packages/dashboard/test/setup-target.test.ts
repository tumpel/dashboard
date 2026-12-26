import assert from "node:assert/strict";
import { test } from "node:test";
import type { HarnessCatalogEntry, PersonaSummary, SecretKey, SecretSet } from "../src/api/port.ts";
import { setupTarget } from "../src/fleet.ts";

const persona = (name: string, secretSetIds: string[]): PersonaSummary => ({
  personaId: name,
  tenantId: "tnt_a",
  name,
  harness: "ClaudeCode",
  secretSetId: secretSetIds[0] ?? "",
  secretSetIds,
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  tumpelMcp: false,
  files: [],
  createdAt: 0,
  updatedAt: 0,
});
const set = (secretSetId: string, keys: SecretKey[]): SecretSet => ({
  secretSetId,
  tenantId: "tnt_a",
  name: secretSetId,
  keys,
  createdAt: 0,
  updatedAt: 0,
});
const catalog: HarnessCatalogEntry[] = [
  {
    harness: "ClaudeCode",
    harnessVersion: "1.0.0",
    credentialChoice: "CatalogOrder",
    credentials: [
      {
        provider: "Anthropic",
        kind: "SubscriptionToken",
        variable: "CLAUDE_CODE_OAUTH_TOKEN",
        fixed: [],
        arguments: [],
        costBasis: "NotBilled",
        modelSupport: { kind: "ProviderChecked" },
      },
    ],
    personaFilePaths: [],
    installRecipe: { kind: "Npm", package: "example", packageVersion: "1.0.0" },
    compactTranscript: true,
    goals: false,
  },
];
const expired: SecretKey = {
  kind: "SubscriptionToken",
  name: "CLAUDE_CODE_OAUTH_TOKEN",
  provider: "Anthropic",
  expiresAt: "2026-01-01T00:00:00Z",
  updatedAt: 0,
};
const now = Date.parse("2026-12-26T00:00:00Z");

test("setup fills the default persona's set with the expired token, also when another persona is refused first", () => {
  const target = setupTarget(
    [persona("Newer", ["empty"]), persona("Default", ["aws", "claude"])],
    [set("empty", []), set("aws", [{ kind: "Variable", name: "AWS_REGION", updatedAt: 0 }]), set("claude", [expired])],
    catalog,
    now,
  );
  assert.equal(target?.persona.name, "Default");
  assert.equal(target?.secretSet.secretSetId, "claude");
  assert.equal(target?.problem.code, "CredentialExpired");
});

test("a GitHub token counts as held elsewhere only in another set of the same persona", () => {
  const gitHub: SecretKey = { kind: "Variable", name: "GITHUB_TOKEN", updatedAt: 0 };
  const elsewhere = (secretSetIds: string[], sets: SecretSet[]) =>
    setupTarget([persona("Default", secretSetIds)], sets, catalog, now)?.gitHubTokenElsewhere;
  assert.equal(elsewhere(["a", "b"], [set("a", [gitHub]), set("b", [expired])]), true);
  assert.equal(elsewhere(["b"], [set("a", [gitHub]), set("b", [expired])]), false);
  assert.equal(elsewhere(["b"], [set("b", [expired, gitHub])]), false);
});
