import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { notifyUpdate } from "../shell/app-shell";
import { fakeApi, memberWhoami, never, problem, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Settings/SessionTimers", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };
const NOW = Date.parse("2026-11-15T14:02:11+01:00");
const PATH = tenantPath("/session-lifecycle");

const TIMED = {
  getSessionLifecycle: async () => ({ idleSeconds: 60, suspendedSeconds: 7200, stoppedSeconds: 86_400, updatedAt: NOW }),
};

export const Owner: Story = {
  args: { path: PATH, api: fakeApi(TIMED) },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    expect(await page.findByRole("button", { name: "Save timers" })).toBeEnabled();
  },
};

export const Owner390Px: Story = { args: Owner.args, globals: MOBILE };

export const Member: Story = {
  args: { path: PATH, api: fakeApi({ ...TIMED, whoami: memberWhoami }) },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    expect(await page.findByText("An Owner changes these timers.")).toBeVisible();
    expect(page.queryByRole("button", { name: "Save timers" })).toBeNull();
  },
};

export const Member390Px: Story = { args: Member.args, globals: MOBILE };

export const Loading: Story = { args: { path: PATH, api: fakeApi({ getSessionLifecycle: never }) } };

export const OlderControlPlane: Story = {
  args: {
    path: PATH,
    api: fakeApi({
      getSessionLifecycle: async () => {
        throw problem(404, "NotFound", "Not found", "This control plane has no session timers.", "Update the control plane.");
      },
    }),
  },
};

export const UnknownConfigResource: Story = {
  args: { path: PATH, api: fakeApi(TIMED) },
  play: async ({ canvasElement }) => {
    notifyUpdate(["SessionLifecycleFromANewerControlPlane"]);
    const page = within(canvasElement);
    expect(await page.findByRole("button", { name: "Save timers" })).toBeEnabled();
  },
};
