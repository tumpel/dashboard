import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { createServer } from "vite";
import type { HarnessCatalogEntry, KnownSecretKey } from "../src/api/port.ts";
import { catalogKinds, catalogProviders, catalogVariable, withSecret } from "../src/secret-wizard.ts";

const credentials = (list: HarnessCatalogEntry["credentials"]): HarnessCatalogEntry =>
  ({ credentials: list }) as HarnessCatalogEntry;

const CATALOG = [
  credentials([
    {
      provider: "Anthropic",
      kind: "ApiKey",
      variable: "ANTHROPIC_API_KEY",
      fixed: [],
      arguments: [],
      costBasis: "Billed",
      modelSupport: { kind: "ProviderChecked" },
    },
    {
      provider: "Anthropic",
      kind: "SubscriptionToken",
      variable: "CLAUDE_CODE_OAUTH_TOKEN",
      fixed: [],
      arguments: [],
      costBasis: "NotBilled",
      modelSupport: { kind: "ProviderChecked" },
    },
    {
      provider: "OpenRouter",
      kind: "ApiKey",
      variable: "ANTHROPIC_AUTH_TOKEN",
      fixed: [{ name: "ANTHROPIC_BASE_URL", value: "https://openrouter.ai/api" }],
      arguments: [],
      costBasis: "Billed",
      modelSupport: { kind: "ProviderChecked" },
    },
  ]),
  credentials([
    {
      provider: "OpenRouter",
      kind: "ApiKey",
      variable: "OPENROUTER_API_KEY",
      fixed: [],
      arguments: [],
      costBasis: "Billed",
      modelSupport: { kind: "ProviderChecked" },
    },
  ]),
];

const GEMINI: HarnessCatalogEntry = {
  harness: "Gemini",
  harnessVersion: "0.71.1",
  credentialChoice: "CatalogOrder",
  credentials: [
    {
      provider: "Google",
      kind: "CredentialFile",
      variable: "GEMINI_OAUTH_CREDS_JSON",
      path: ".gemini/oauth_creds.json",
      fixed: [],
      arguments: [],
      costBasis: "NotBilled",
      modelSupport: { kind: "ProviderChecked" },
    },
  ],
  personaFilePaths: [],
  installRecipe: { kind: "Npm", package: "@google/gemini-cli", packageVersion: "0.71.1" },
  compactTranscript: false,
  goals: false,
};

const GEMINI_WITH_KEY: HarnessCatalogEntry = {
  ...GEMINI,
  credentials: [
    ...GEMINI.credentials,
    {
      provider: "Google",
      kind: "ApiKey",
      variable: "GEMINI_API_KEY",
      fixed: [],
      arguments: [],
      costBasis: "Billed",
      modelSupport: { kind: "ProviderChecked" },
    },
  ],
};

test("the plain wizard omits providers that only have credential files", () => {
  assert.deepEqual(catalogProviders([...CATALOG, GEMINI]), ["Anthropic", "OpenRouter"]);
});

test("the catalog offers Google with its Gemini API key", () => {
  const catalog = [GEMINI_WITH_KEY];
  assert.deepEqual(catalogProviders(catalog), ["Google"]);
  assert.deepEqual(catalogKinds(catalog, "Google"), ["ApiKey"]);
  assert.equal(catalogVariable(catalog, "Google", "ApiKey"), "GEMINI_API_KEY");
});

const nodeTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
GlobalRegistrator.register({ url: "http://localhost/" });
const domTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
Object.assign(globalThis, nodeTimers);
const vite = await createServer({
  root: join(import.meta.dirname, ".."),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  ssr: { noExternal: [/^@tanstack\//], resolve: { conditions: ["tumpel-source", "browser", "development"] } },
});
const { StoryApp, fakeApi, tenantPath } = (await vite.ssrLoadModule(
  "/src/stories/harness.tsx",
)) as typeof import("../src/stories/harness.tsx");
await vite.close();
Object.assign(globalThis, domTimers);

test("choosing Google shows the API key field and Add secret button", async (t) => {
  const { createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  t.after(async () => {
    root.unmount();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await GlobalRegistrator.unregister();
  });
  const { fireEvent, screen } = await import("@testing-library/dom");
  root.render(
    createElement(StoryApp, {
      path: tenantPath("/secrets/sst_placeholder03/add?secret=Plain"),
      api: fakeApi({ listHarnessCatalog: async () => [GEMINI_WITH_KEY] }),
    }),
  );

  const provider = await screen.findByLabelText("For");
  fireEvent.change(provider, { target: { value: "Google" } });
  const key = await screen.findByLabelText("API key");
  assert.equal(key.getAttribute("type"), "password");
  assert.equal(screen.getByLabelText("Variable name").getAttribute("value"), "GEMINI_API_KEY");
  assert.equal(screen.getByRole("button", { name: "Add secret" }).hasAttribute("disabled"), true);
  fireEvent.input(key, { target: { value: "placeholder-key" } });
  assert.equal(screen.getByRole("button", { name: "Add secret" }).hasAttribute("disabled"), false);
});

test("the variable name comes from the catalog entry that needs no fixed variables", () => {
  assert.equal(catalogVariable(CATALOG, "OpenRouter", "ApiKey"), "OPENROUTER_API_KEY");
  assert.equal(catalogVariable(CATALOG, "Anthropic", "SubscriptionToken"), "CLAUDE_CODE_OAUTH_TOKEN");
  assert.deepEqual(catalogKinds(CATALOG, "Anthropic"), ["ApiKey", "SubscriptionToken"]);
  assert.deepEqual(catalogKinds(CATALOG, "OpenRouter"), ["ApiKey"]);
});

test("adding a secret keeps every stored value and replaces the provider's credential", () => {
  const stored: KnownSecretKey[] = [
    { kind: "ApiKey", name: "ANTHROPIC_API_KEY", provider: "Anthropic", updatedAt: 0 },
    {
      kind: "SubscriptionToken",
      name: "OLD",
      provider: "OpenAi",
      expiresAt: "2027-01-01T00:00:00+00:00",
      updatedAt: 0,
    },
    { kind: "Variable", name: "NPM_TOKEN", updatedAt: 0 },
  ];
  const added = {
    kind: "SubscriptionToken",
    name: "CLAUDE_CODE_OAUTH_TOKEN",
    provider: "Anthropic",
    value: "token",
    expiresAt: "2027-11-16T00:00:00+01:00",
  } as const;
  assert.deepEqual(withSecret(stored, added), [
    { kind: "SubscriptionToken", name: "OLD", provider: "OpenAi", expiresAt: "2027-01-01T00:00:00+00:00" },
    { kind: "Variable", name: "NPM_TOKEN" },
    added,
  ]);
  assert.deepEqual(withSecret(stored, { kind: "Variable", name: "NPM_TOKEN", value: "new" }).at(-1), {
    kind: "Variable",
    name: "NPM_TOKEN",
    value: "new",
  });
  assert.equal(withSecret(stored, { kind: "Variable", name: "NPM_TOKEN", value: "new" }).length, 3);
});
