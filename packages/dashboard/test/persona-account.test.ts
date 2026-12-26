import assert from "node:assert/strict";
import { test } from "node:test";
import type { HarnessCatalogEntry, SecretKey, SecretSet } from "../src/api/port.ts";
import { accountsOf, replacedBy } from "../src/persona-account.ts";

type Credential = HarnessCatalogEntry["credentials"][number];

const accepted = (provider: Credential["provider"], kind: Credential["kind"], variable: string): Credential => ({
  provider,
  kind,
  variable,
  fixed: [],
  arguments: [],
  costBasis: "Billed",
  modelSupport: { kind: "ProviderChecked" },
});
const variable = (name: string): SecretKey => ({ kind: "Variable", name, updatedAt: 1 });
const claude: SecretKey = {
  kind: "SubscriptionToken",
  name: "CLAUDE",
  provider: "Anthropic",
  expiresAt: "2027-12-04T00:00:00Z",
  updatedAt: 1,
};
const openRouter: SecretKey = { kind: "ApiKey", name: "ROUTER", provider: "OpenRouter", updatedAt: 1 };
const set = (name: string, keys: SecretKey[]): SecretSet => ({
  secretSetId: name,
  tenantId: "tnt_a",
  name,
  keys,
  createdAt: 1,
  updatedAt: 1,
});
const credentials = [
  accepted("Anthropic", "SubscriptionToken", "CLAUDE_CODE_OAUTH_TOKEN"),
  accepted("OpenRouter", "ApiKey", "ANTHROPIC_AUTH_TOKEN"),
];
const found = (credentialChoice: HarnessCatalogEntry["credentialChoice"], sets: SecretSet[]) =>
  accountsOf({ credentialChoice, credentials }, sets).map(({ label, secretSet }) => [label, secretSet.name]);

const cloudflare = set("cloudflare", [variable("CLOUDFLARE_API_TOKEN")]);
const team = set("team", [claude, variable("GH_TOKEN")]);
const router = set("router", [openRouter]);

test("the account comes from whichever set holds it, and the catalog's order decides between two", () => {
  assert.deepEqual(found("CatalogOrder", [cloudflare, router, team]), [["Anthropic subscription", "team"]]);
});

test("a harness that chooses by model lists one account for each provider", () => {
  assert.deepEqual(found("ModelProvider", [router, team]), [
    ["Anthropic subscription", "team"],
    ["OpenRouter API key", "router"],
  ]);
});

test("a plain variable under the harness's own name is the account, and any other variable is none", () => {
  assert.deepEqual(found("CatalogOrder", [set("plain", [variable("ANTHROPIC_AUTH_TOKEN")])]), [
    ["OpenRouter API key", "plain"],
  ]);
  assert.deepEqual(found("CatalogOrder", [cloudflare]), []);
});

test("a login file counts only under the name the harness reads", () => {
  const file = (name: string): SecretKey => ({
    kind: "CredentialFile",
    name,
    provider: "OpenAi",
    expiresAt: "2027-12-04T00:00:00Z",
    updatedAt: 1,
  });
  const entry = {
    credentialChoice: "CatalogOrder" as const,
    credentials: [accepted("OpenAi", "CredentialFile", "CODEX_AUTH_JSON")],
  };
  assert.deepEqual(accountsOf(entry, [set("other", [file("OTHER_JSON")])]), []);
  assert.equal(accountsOf(entry, [set("codex", [file("CODEX_AUTH_JSON")])])[0]?.label, "OpenAI login");
});

test("a set replaces every chosen set that holds the same variable or provider, and no other", () => {
  const personal = set("personal", [{ ...claude, name: "OTHER" }, variable("CLOUDFLARE_API_TOKEN")]);
  assert.deepEqual(replacedBy(personal, [cloudflare, team, router]), [cloudflare, team]);
});
