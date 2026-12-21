import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import type { ConfigPlan } from "../api/port";
import { IMPORT_PLAN } from "./first-run-fixtures";
import { fakeApi, problem, StoryApp, tenantPath, throughRealClient } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/SecretSets/ConfigImport", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const path = tenantPath("/secrets");

const CONFIG = {
  personas: [
    {
      name: "example",
      harness: "ClaudeCode",
      secretSetName: "example",
      files: [{ path: ".claude/CLAUDE.md", from: "example/CLAUDE.md" }],
    },
  ],
  secretSets: [
    {
      name: "example",
      secrets: [
        {
          kind: "SubscriptionToken",
          name: "CLAUDE_CODE_OAUTH_TOKEN",
          provider: "Anthropic",
          expiresAt: { env: "EXAMPLE_CLAUDE_CODE_OAUTH_TOKEN_EXPIRES_AT" },
          valueFrom: { env: "EXAMPLE_CLAUDE_CODE_OAUTH_TOKEN" },
        },
        { kind: "Variable", name: "GITHUB_TOKEN", valueFrom: { env: "EXAMPLE_GITHUB_TOKEN" } },
      ],
    },
  ],
  harnessPins: [],
  hosts: [],
};

const upload = async (label: RegExp, file: File) => {
  const screen = within(document.body);
  await userEvent.upload(await screen.findByLabelText(label), file);
};

const chooseConfig = (text: string) => async () => {
  await upload(/Tenant config file/, new File([text], "example.json", { type: "application/json" }));
};

const showPlan = async () => {
  await chooseConfig(JSON.stringify(CONFIG))();
  const screen = within(document.body);
  await upload(/File example\/CLAUDE\.md/, new File(["Work the issue.\n"], "CLAUDE.md"));
  await userEvent.type(
    await screen.findByLabelText("EXAMPLE_CLAUDE_CODE_OAUTH_TOKEN_EXPIRES_AT"),
    "2027-01-31T09:00:00+01:00",
  );
  await userEvent.type(await screen.findByLabelText("EXAMPLE_CLAUDE_CODE_OAUTH_TOKEN"), "placeholder-token");
  await userEvent.type(await screen.findByLabelText("EXAMPLE_GITHUB_TOKEN"), "placeholder-github-token");
  await userEvent.click(await screen.findByRole("button", { name: "Show the plan" }));
};

const enterEverything = async () => {
  await showPlan();
  await within(document.body).findByText(/applying it deletes them/);
};

export const ChooseFile: Story = { args: { path, api: fakeApi() } };

export const EnterSecrets: Story = {
  args: { path, api: fakeApi() },
  play: enterEverything,
};

export const InvalidFile: Story = {
  args: { path, api: fakeApi() },
  play: chooseConfig(JSON.stringify({ ...CONFIG, hosts: undefined, personas: [{ name: "" }] })),
};

export const ApplyFailed: Story = {
  args: {
    path,
    api: fakeApi({
      applyTenantConfig: () =>
        Promise.reject(
          problem(
            422,
            "HarnessNotInCatalog",
            "Harness not in the catalog",
            "create persona example running ClaudeCode on secret set example was refused (personas.create names ClaudeCode, of which the catalog holds no version your tenant can run); applied before it: create secret set example",
            "Name a harness the harness catalog lists, or pin one of its listed versions",
          ),
        ),
    }),
  },
  play: async () => {
    await enterEverything();
    await userEvent.click(await within(document.body).findByRole("button", { name: "Apply" }));
  },
};

const planWith = (changes: ConfigPlan["changes"]): ConfigPlan => ({ changes });

export const SessionTimersChange: Story = {
  args: {
    path,
    api: fakeApi({
      planTenantConfig: async () =>
        planWith([
          {
            action: "Update",
            resource: "SessionLifecycle",
            name: "session lifecycle",
            description: "update session lifecycle: idle 60 s, suspended 7200 s, stopped 86400 s",
          },
        ]),
    }),
  },
  play: async () => {
    await showPlan();
    await within(document.body).findByText(/update session lifecycle/);
  },
};

export const UnknownConfigResource: Story = {
  args: {
    path,
    api: fakeApi({
      planTenantConfig: (body) =>
        throughRealClient(
          {
            changes: [
              ...IMPORT_PLAN.changes.slice(0, 2),
              { action: "Delete", resource: "Gizmo", name: "future", description: "delete gizmo future" },
            ],
          },
          (api) => api.planTenantConfig(body),
        ),
    }),
  },
  play: async () => {
    await showPlan();
    const screen = within(document.body);
    expect(await screen.findByText(/create persona example running ClaudeCode/)).toBeVisible();
    expect(await screen.findByText(/The file leaves out delete gizmo future/)).toBeVisible();
    expect(await screen.findByText(/Gizmo/)).toBeVisible();
  },
};
