import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeApi, never, problem, StoryApp, signedOutFailure, tenantPath, unreachable } from "./harness";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Shell/AppShell", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

export const Desktop: Story = { args: { path: tenantPath("/overview") } };

export const Phone390Px: Story = { args: { path: tenantPath("/overview") }, globals: MOBILE };

export const SignedOut: Story = {
  args: {
    path: tenantPath("/hosts"),
    api: fakeApi({
      whoami: () => Promise.reject(signedOutFailure),
      listHosts: () => Promise.reject(signedOutFailure),
      listHostUsage: never,
    }),
  },
};

export const Forbidden: Story = {
  args: {
    path: tenantPath("/hosts"),
    api: fakeApi({
      listHosts: () =>
        Promise.reject(
          problem(
            403,
            "Forbidden",
            "Owners only",
            "Your role is Member. Only an Owner can list hosts.",
            "Ask an Owner of this tenant.",
          ),
        ),
    }),
  },
};

export const Unreachable: Story = {
  args: {
    path: tenantPath("/hosts"),
    api: fakeApi({
      listHosts: () => Promise.reject(unreachable("Hosts_list")),
      listHostUsage: () => Promise.reject(unreachable("Hosts_listUsage")),
    }),
  },
};

export const LostConnection: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({
      followEvents: (listener) => {
        const timer = setTimeout(() => listener.onLost(), 0);
        return { setTranscriptFollows: () => undefined, stop: () => clearTimeout(timer) };
      },
    }),
  },
};
export const LostConnection390Px: Story = { args: LostConnection.args, globals: MOBILE };

export const PhoneMoreSheet: Story = {
  args: { path: tenantPath("/overview#more") },
  globals: MOBILE,
};
