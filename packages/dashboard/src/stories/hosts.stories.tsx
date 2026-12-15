import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeApi, never, problem, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Hosts/HostList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Default: Story = { args: { path: tenantPath("/hosts") } };

export const Default390Px: Story = { args: { path: tenantPath("/hosts") }, globals: MOBILE };

export const Filtered: Story = { args: { path: tenantPath("/hosts?state=Offline") } };

export const Filtered390Px: Story = { args: { path: tenantPath("/hosts?state=Offline") }, globals: MOBILE };

export const Loading: Story = {
  args: { path: tenantPath("/hosts"), api: fakeApi({ listHosts: never, listHostUsage: never }) },
};

export const Empty: Story = {
  args: { path: tenantPath("/hosts"), api: fakeApi({ listHosts: async () => [], listHostUsage: async () => [] }) },
};

export const Empty390Px: Story = {
  args: { path: tenantPath("/hosts"), api: fakeApi({ listHosts: async () => [], listHostUsage: async () => [] }) },
  globals: MOBILE,
};

const ListError: Story = {
  args: {
    path: tenantPath("/hosts"),
    api: fakeApi({
      listHosts: () =>
        Promise.reject(
          problem(
            400,
            "InvalidRequest",
            "Hosts did not load",
            "Hosts_list refused the request.",
            "Retry. If it keeps failing, report it with the time shown.",
          ),
        ),
    }),
  },
};

export { ListError as Error };
