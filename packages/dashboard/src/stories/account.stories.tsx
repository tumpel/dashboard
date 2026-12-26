import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeApi, never, StoryApp, tenantPath, unreachable } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Account/Account", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Default: Story = { args: { path: tenantPath("/account") } };

export const Default390Px: Story = { args: { path: tenantPath("/account") }, globals: MOBILE };

export const Loading: Story = {
  args: { path: tenantPath("/account"), api: fakeApi({ whoami: never, listDevicePage: never }) },
};

export const NoDevices: Story = {
  args: {
    path: tenantPath("/account"),
    api: fakeApi({ listDevicePage: async () => ({ items: [], nextCursor: null }) }),
  },
};

export const NoDevices390Px: Story = {
  args: {
    path: tenantPath("/account"),
    api: fakeApi({ listDevicePage: async () => ({ items: [], nextCursor: null }) }),
  },
  globals: MOBILE,
};

const DevicesError: Story = {
  args: {
    path: tenantPath("/account"),
    api: fakeApi({ listDevicePage: () => Promise.reject(unreachable("Devices_list")) }),
  },
};

export { DevicesError as Error };
