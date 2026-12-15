import type { Meta, StoryObj } from "@storybook/react-vite";
import type { SecretSet } from "../api/port";
import { fakeApi, never, problem, StoryApp, TENANT_ID, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/SecretSets/SecretSetList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const longLoginFile = (index: number): SecretSet["keys"][number] => ({
  kind: "CredentialFile",
  name: `LOGIN_FILE_${index}${"Y".repeat(70)}`,
  provider: "OpenAi",
  expiresAt: "2027-02-01T00:00:00+01:00",
  updatedAt: 0,
});

const longSet: SecretSet = {
  secretSetId: "sst_long",
  tenantId: TENANT_ID,
  name: `secret-set-${"x".repeat(72)}`,
  keys: [
    {
      kind: "SubscriptionToken",
      name: "CLAUDE_CODE_OAUTH_TOKEN",
      provider: "Anthropic",
      expiresAt: "2027-01-01T00:00:00+01:00",
      updatedAt: 0,
    },
    { kind: "ApiKey", name: "OPENROUTER_API_KEY", provider: "OpenRouter", updatedAt: 0 },
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(longLoginFile),
  ],
  createdAt: 0,
  updatedAt: 0,
};

export const Default: Story = { args: { path: tenantPath("/secrets") } };

export const Default390Px: Story = {
  args: { path: tenantPath("/secrets"), api: fakeApi({ listSecretSets: async () => [longSet] }) },
  globals: MOBILE,
};

export const Loading: Story = {
  args: { path: tenantPath("/secrets"), api: fakeApi({ listSecretSets: never, listPersonas: never }) },
};

export const Empty: Story = {
  args: { path: tenantPath("/secrets"), api: fakeApi({ listSecretSets: async () => [] }) },
};

export const Empty390Px: Story = {
  args: { path: tenantPath("/secrets"), api: fakeApi({ listSecretSets: async () => [] }) },
  globals: MOBILE,
};

const ListError: Story = {
  args: {
    path: tenantPath("/secrets"),
    api: fakeApi({
      listSecretSets: () =>
        Promise.reject(
          problem(
            400,
            "InvalidRequest",
            "Secret sets did not load",
            "SecretSets_list refused the request.",
            "Retry. If it keeps failing, report it with the time shown.",
          ),
        ),
    }),
  },
};

export { ListError as Error };
