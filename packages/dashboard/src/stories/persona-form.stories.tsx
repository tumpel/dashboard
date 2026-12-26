import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, within } from "storybook/test";
import type { Persona, SecretSet, TumpelApi } from "../api/port";
import { CATALOG, fakeApi, never, PERSONAS, SECRET_SETS, StoryApp, TENANT_ID, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Personas/PersonaForm", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const editPath = tenantPath("/personas/prs_placeholder01?file=.claude%2FCLAUDE.md");

const typeIntoFile = async (canvasElement: HTMLElement, kib: number): Promise<void> => {
  const editor = await within(canvasElement).findByLabelText(".claude/CLAUDE.md", undefined, { timeout: 5000 });
  fireEvent.change(editor, { target: { value: `# Ticket worker\n${"x".repeat(kib * 1024)}` } });
};

export const Edit: Story = { args: { path: editPath } };

export const Edit390Px: Story = { args: Edit.args, globals: MOBILE };

export const Create: Story = { args: { path: tenantPath("/personas/new?harness=ClaudeCode") } };

export const Create390Px: Story = { args: Create.args, globals: MOBILE };

const UPDATED = Date.parse("2026-11-04T10:00:00+01:00");

const claudeToken = (expiresAt: string): SecretSet["keys"][number] => ({
  kind: "SubscriptionToken",
  name: "CLAUDE_CODE_OAUTH_TOKEN",
  provider: "Anthropic",
  expiresAt,
  updatedAt: UPDATED,
});

const variable = (name: string): SecretSet["keys"][number] => ({ kind: "Variable", name, updatedAt: UPDATED });

const secretSet = (name: string, keys: SecretSet["keys"]): SecretSet => ({
  secretSetId: `sst_${name}`,
  tenantId: TENANT_ID,
  name,
  keys,
  createdAt: UPDATED,
  updatedAt: UPDATED,
});

const HELD_SETS: SecretSet[] = [
  secretSet("kimi", [variable("KIMI_API_TOKEN")]),
  secretSet("claude-team", [claudeToken("2027-12-04T09:00:00+01:00"), variable("GH_TOKEN"), variable("NPM_TOKEN")]),
  secretSet("claude-personal", [claudeToken("2027-12-03T09:00:00+01:00"), variable("CLOUDFLARE_API_TOKEN")]),
  secretSet("claude-old", [claudeToken("2026-11-14T09:00:00+01:00")]),
  secretSet("anthropic-api", [
    { kind: "ApiKey", name: "ANTHROPIC_API_KEY", provider: "Anthropic", updatedAt: UPDATED },
  ]),
  secretSet("openrouter", [{ kind: "ApiKey", name: "OPENROUTER_API_KEY", provider: "OpenRouter", updatedAt: UPDATED }]),
  secretSet("cloudflare", [variable("CLOUDFLARE_API_TOKEN")]),
];

const holding = (names: string[], fields: Partial<Persona> = {}): TumpelApi => {
  const ids = names.map((name) => `sst_${name}`);
  let persona: Persona = { ...(PERSONAS[0] as Persona), name: "Builder", secretSetIds: ids, ...fields };
  return fakeApi({
    listSecretSets: async () => [...HELD_SETS, ...SECRET_SETS],
    getPersona: async () => persona,
    patchPersona: async (_personaId, patch) => {
      persona = { ...persona, secretSetIds: patch.secretSetIds ?? persona.secretSetIds, updatedAt: Date.now() };
      return persona;
    },
  });
};

const openSecretSets = async (canvasElement: HTMLElement): Promise<void> => {
  fireEvent.click(await within(canvasElement).findByRole("button", { name: "Edit" }, { timeout: 5000 }));
  await within(document.body).findByRole("checkbox", { name: /^claude-team/ });
};

export const SeveralSecretSets: Story = {
  args: { path: tenantPath("/personas/prs_placeholder01"), api: holding(["cloudflare", "claude-team"]) },
};

export const SeveralSecretSets390Px: Story = { args: SeveralSecretSets.args, globals: MOBILE };

export const EditSecretSets: Story = {
  args: SeveralSecretSets.args,
  play: ({ canvasElement }) => openSecretSets(canvasElement),
};

export const EditSecretSets390Px: Story = { ...EditSecretSets, globals: MOBILE };

export const ExpiredAccount: Story = {
  args: { path: tenantPath("/personas/prs_placeholder01"), api: holding(["cloudflare", "claude-old"]) },
};

export const NoKnownAccount: Story = {
  args: { path: tenantPath("/personas/prs_placeholder01"), api: holding(["kimi"]) },
};

export const ModelPicksAccount: Story = {
  args: {
    path: tenantPath("/personas/prs_placeholder01"),
    api: {
      ...holding(["anthropic-api", "openrouter"]),
      listHarnessCatalog: async () => CATALOG.map((entry) => ({ ...entry, credentialChoice: "ModelProvider" })),
    },
  },
};

export const Uploading: Story = {
  args: { path: editPath, api: fakeApi({ uploadPersonaFile: never }) },
  play: async ({ canvasElement }) => {
    await typeIntoFile(canvasElement, 84);
    await within(canvasElement).findByText("85 KiB, Changed");
    fireEvent.click(within(canvasElement).getByRole("button", { name: "Save" }));
  },
};

export const TooLarge: Story = {
  args: { path: editPath },
  play: async ({ canvasElement }) => {
    await typeIntoFile(canvasElement, 295);
  },
};

export const TooLarge390Px: Story = { ...TooLarge, globals: MOBILE };

const LONG_PATH = ".claude/agents/a-particularly-long-reviewer-agent-name-that-keeps-going/reviewer.md";

export const LongFilePath390Px: Story = {
  args: {
    path: tenantPath(`/personas/prs_placeholder01?file=${encodeURIComponent(LONG_PATH)}`),
    api: fakeApi({
      listHarnessCatalog: async () =>
        CATALOG.map((entry) =>
          entry.harness === "ClaudeCode"
            ? { ...entry, personaFilePaths: [...entry.personaFilePaths, LONG_PATH] }
            : entry,
        ),
    }),
  },
  globals: MOBILE,
};

export const CreateVibe: Story = { args: { path: tenantPath("/personas/new?harness=MistralAgent") } };

export const EditVibe: Story = { args: { path: tenantPath("/personas/prs_placeholder04?file=.vibe%2Fconfig.toml") } };

export const MaxIdle: Story = { args: { path: tenantPath("/personas/prs_placeholder02") } };

export const MaxIdleZero: Story = { args: { path: tenantPath("/personas/prs_placeholder03") } };

export const NoMaxIdle: Story = { args: { path: tenantPath("/personas/prs_placeholder01") } };
