import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeApi, never, problem, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/SecretSets/SecretSetList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Default: Story = { args: { path: tenantPath("/secrets") } };

export const Default390Px: Story = { args: { path: tenantPath("/secrets") }, globals: MOBILE };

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
