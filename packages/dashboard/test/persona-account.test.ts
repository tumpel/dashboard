import assert from "node:assert/strict";
import { test } from "node:test";
import type { HarnessCatalogEntry, SecretKey, SecretSet } from "../src/api/port.ts";
import { accountsOf, setsReplacedBy } from "../src/persona-account.ts";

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
const expiresAt = "2027-12-04T00:00:00Z";
const set = (name: string, keys: SecretKey[]): SecretSet => ({
  secretSetId: name,
  tenantId: "tnt_a",
  name,
  keys,
  createdAt: 1,
  updatedAt: 1,
});

test("the account comes from whichever set holds it, and the catalog's order decides between two", () => {
  const accounts = accountsOf(
    {
      credentialChoice: "CatalogOrder",
      credentials: [
        accepted("Anthropic", "SubscriptionToken", "CLAUDE_CODE_OAUTH_TOKEN"),
        accepted("OpenRouter", "ApiKey", "ANTHROPIC_AUTH_TOKEN"),
      ],
    },
    [
      set("cloudflare", [{ kind: "Variable", name: "CLOUDFLARE_API_TOKEN", updatedAt: 1 }]),
      set("router", [{ kind: "ApiKey", name: "ROUTER", provider: "OpenRouter", updatedAt: 1 }]),
      set("team", [{ kind: "SubscriptionToken", name: "CLAUDE", provider: "Anthropic", expiresAt, updatedAt: 1 }]),
    ],
  );
  assert.deepEqual(
    accounts.map(({ label, secretSet }) => [label, secretSet.name]),
    [["Anthropic subscription", "team"]],
  );
});

test("a harness that chooses by model lists one account for each provider", () => {
  const accounts = accountsOf(
    {
      credentialChoice: "ModelProvider",
      credentials: [
        accepted("Anthropic", "SubscriptionToken", "CLAUDE_CODE_OAUTH_TOKEN"),
        accepted("OpenRouter", "ApiKey", "OPENROUTER_API_KEY"),
      ],
    },
    [
      set("router", [{ kind: "ApiKey", name: "ROUTER", provider: "OpenRouter", updatedAt: 1 }]),
      set("team", [{ kind: "SubscriptionToken", name: "CLAUDE", provider: "Anthropic", expiresAt, updatedAt: 1 }]),
    ],
  );
  assert.deepEqual(
    accounts.map(({ label, secretSet }) => [label, secretSet.name]),
    [
      ["Anthropic subscription", "team"],
      ["OpenRouter API key", "router"],
    ],
  );
});

test("a plain variable under the harness's own name is the account, and any other variable is none", () => {
  const entry = {
    credentialChoice: "CatalogOrder" as const,
    credentials: [accepted("Anthropic", "ApiKey", "ANTHROPIC_API_KEY")],
  };
  const named = accountsOf(entry, [set("plain", [{ kind: "Variable", name: "ANTHROPIC_API_KEY", updatedAt: 1 }])]);
  assert.equal(named[0]?.label, "Anthropic API key");
  assert.deepEqual(accountsOf(entry, [set("other", [{ kind: "Variable", name: "GH_TOKEN", updatedAt: 1 }])]), []);
});

test("a login file counts only under the name the harness reads, and a plain variable there is no login", () => {
  const entry = {
    credentialChoice: "CatalogOrder" as const,
    credentials: [
      accepted("Google", "CredentialFile", "ANTIGRAVITY_OAUTH_TOKEN"),
      accepted("Google", "ApiKey", "GEMINI_API_KEY"),
    ],
  };
  const login = (name: string): SecretKey => ({
    kind: "CredentialFile",
    name,
    provider: "Google",
    expiresAt,
    updatedAt: 1,
  });
  assert.equal(accountsOf(entry, [set("login", [login("ANTIGRAVITY_OAUTH_TOKEN")])])[0]?.label, "Google login");
  assert.deepEqual(accountsOf(entry, [set("login", [login("OTHER")])]), []);
  const plain = set("plain", [
    { kind: "Variable", name: "ANTIGRAVITY_OAUTH_TOKEN", updatedAt: 1 },
    { kind: "ApiKey", name: "GEMINI_API_KEY", provider: "Google", updatedAt: 1 },
  ]);
  assert.equal(accountsOf(entry, [plain])[0]?.label, "Google API key");
});

test("a plain variable under the old Codex file name is a login", () => {
  const entry = {
    credentialChoice: "CatalogOrder" as const,
    credentials: [accepted("OpenAi", "CredentialFile", "CODEX_AUTH_JSON")],
  };
  const codex = set("codex", [{ kind: "Variable", name: "CODEX_AUTH_JSON", updatedAt: 1 }]);
  assert.equal(accountsOf(entry, [codex])[0]?.label, "OpenAI login");
});

test("a set replaces every chosen set that holds the same variable or provider, and no other", () => {
  const picked = set("picked", [
    { kind: "ApiKey", name: "OTHER", provider: "Anthropic", updatedAt: 1 },
    { kind: "Variable", name: "CLOUDFLARE_API_TOKEN", updatedAt: 1 },
    { kind: "ApiKey", name: "NEW_A", provider: "Unrecognised", updatedAt: 1 },
  ]);
  const chosen = [
    set("cloudflare", [{ kind: "Variable", name: "CLOUDFLARE_API_TOKEN", updatedAt: 1 }]),
    set("team", [{ kind: "SubscriptionToken", name: "CLAUDE", provider: "Anthropic", expiresAt, updatedAt: 1 }]),
    set("router", [{ kind: "ApiKey", name: "ROUTER", provider: "OpenRouter", updatedAt: 1 }]),
    set("unknown", [{ kind: "ApiKey", name: "NEW_B", provider: "Unrecognised", updatedAt: 1 }]),
  ];
  assert.deepEqual(
    setsReplacedBy(picked, chosen).map(({ name }) => name),
    ["cloudflare", "team"],
  );
});
