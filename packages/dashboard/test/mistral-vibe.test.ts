import assert from "node:assert/strict";
import { test } from "node:test";
import type { HarnessCatalogEntry, PersonaSummary, SecretSet } from "../src/api/port.ts";
import { HARNESS_LABELS } from "../src/catalog.ts";
import { readyPersona } from "../src/fleet.ts";
import { catalogKinds, catalogProviders, catalogVariable, withSecret } from "../src/secret-wizard.ts";

const vibe = (harnessVersion: string): HarnessCatalogEntry => ({
  harness: "MistralAgent",
  harnessVersion,
  credentialChoice: "CatalogOrder",
  credentials: [
    {
      provider: "Mistral",
      kind: "ApiKey",
      variable: "MISTRAL_API_KEY",
      fixed: [],
      arguments: [],
      costBasis: "NotReported",
      modelSupport: { kind: "Listed", models: ["mistral-large-4-0", "mistral-medium-3.5"] },
    },
  ],
  personaFilePaths: [".vibe/config.toml", ".vibe/AGENTS.md"],
  installRecipe: {
    kind: "UvTool",
    package: "mistral-vibe",
    packageVersion: harnessVersion,
    python: "3.14",
    wheels: [{ architecture: "Amd64", url: "https://files.example.com/vibe.whl", sha256: "9".repeat(64) }],
  },
  compactTranscript: true,
  goals: false,
});

const persona: PersonaSummary = {
  personaId: "prs_vibe",
  tenantId: "tnt_a",
  name: "Vibe worker",
  harness: "MistralAgent",
  secretSetId: "sst_vibe",
  secretSetIds: ["sst_vibe"],
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  tumpelMcp: false,
  files: [],
  createdAt: 0,
  updatedAt: 0,
};

const set = (keys: SecretSet["keys"]): SecretSet => ({
  secretSetId: "sst_vibe",
  tenantId: "tnt_a",
  name: "Mistral",
  keys,
  createdAt: 0,
  updatedAt: 0,
});

test("every screen names the MistralAgent harness Mistral Vibe", () => {
  assert.equal(HARNESS_LABELS.MistralAgent, "Mistral Vibe");
});

test("a pasted Mistral API key fills MISTRAL_API_KEY and replaces the set's Mistral key", () => {
  const catalog = [vibe("3.2.0")];
  assert.deepEqual(catalogProviders(catalog), ["Mistral"]);
  assert.deepEqual(catalogKinds(catalog, "Mistral"), ["ApiKey"]);
  assert.equal(catalogVariable(catalog, "Mistral", "ApiKey"), "MISTRAL_API_KEY");
  const added = { kind: "ApiKey", name: "MISTRAL_API_KEY", provider: "Mistral", value: "new" } as const;
  assert.deepEqual(
    withSecret(
      [
        { kind: "ApiKey", name: "MISTRAL_KEY_OLD", provider: "Mistral", updatedAt: 0 },
        { kind: "Variable", name: "GITHUB_TOKEN", updatedAt: 0 },
      ],
      added,
    ),
    [{ kind: "Variable", name: "GITHUB_TOKEN" }, added],
  );
});

test("a Vibe persona is ready with MISTRAL_API_KEY and has no expiry", () => {
  const key = { kind: "ApiKey", name: "MISTRAL_API_KEY", provider: "Mistral", updatedAt: 0 } as const;
  const ready = readyPersona([persona], [set([key])], [vibe("3.2.0")], 0);
  assert.equal(ready.kind, "Ready");
  assert.equal(ready.kind === "Ready" && ready.expiresAt, null);
});

test("a persona is ready when any of its secret sets holds the key", () => {
  const variables = set([{ kind: "Variable", name: "GITHUB_TOKEN", updatedAt: 0 }]);
  const key = { kind: "ApiKey", name: "MISTRAL_API_KEY", provider: "Mistral", updatedAt: 0 } as const;
  const ready = readyPersona(
    [{ ...persona, secretSetIds: ["sst_first", "sst_second"], secretSetId: "sst_first" }],
    [
      { ...variables, secretSetId: "sst_first" },
      { ...set([key]), secretSetId: "sst_second" },
    ],
    [vibe("3.2.0")],
    0,
  );
  assert.equal(ready.kind === "Ready" && ready.secretSet.secretSetId, "sst_second");
});

test("a refused persona gives the secret set that holds the refused credential", () => {
  const variables = set([{ kind: "Variable", name: "GITHUB_TOKEN", updatedAt: 0 }]);
  const token = {
    kind: "SubscriptionToken",
    name: "MISTRAL_TOKEN",
    provider: "Mistral",
    expiresAt: "2027-01-01T00:00:00Z",
    updatedAt: 0,
  } as const;
  const ready = readyPersona(
    [{ ...persona, secretSetIds: ["sst_first", "sst_second"], secretSetId: "sst_first" }],
    [
      { ...variables, secretSetId: "sst_first" },
      { ...set([token]), secretSetId: "sst_second" },
    ],
    [vibe("3.2.0")],
    0,
  );
  assert.equal(ready.kind === "Refused" && ready.secretSet.secretSetId, "sst_second");
});

test("a Vibe persona whose set holds no Mistral key is refused", () => {
  const ready = readyPersona(
    [persona],
    [set([{ kind: "Variable", name: "GITHUB_TOKEN", updatedAt: 0 }])],
    [vibe("3.2.0")],
    0,
  );
  assert.equal(ready.kind, "Refused");
  assert.match(ready.kind === "Refused" ? ready.problem.detail : "", /holds no credential Mistral Vibe reads/);
});
