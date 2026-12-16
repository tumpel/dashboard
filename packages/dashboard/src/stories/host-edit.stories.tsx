import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, within } from "storybook/test";
import type { Host } from "../api/port";
import { fakeApi, HOSTS, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Hosts/HostEdit", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const onlineHost = (): Extract<Host, { presence: "Online" }> => {
  const host = HOSTS.find((item) => item.hostId === "hst_placeholder01");
  if (host?.presence !== "Online") throw new Error("Story host hst_placeholder01 must be Online.");
  return host;
};

const LONG_NAME = "build-runner-".padEnd(100, "x");

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Default: Story = { args: { path: tenantPath("/hosts/hst_placeholder01/edit") } };

export const Default390Px: Story = { args: { path: tenantPath("/hosts/hst_placeholder01/edit") }, globals: MOBILE };

export const DraftPercentages: Story = {
  args: {
    path: tenantPath("/hosts/hst_placeholder01/edit"),
    api: fakeApi({ getHost: async () => ({ ...onlineHost(), name: LONG_NAME }) }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const memory = await canvas.findByLabelText("Memory oversubscription (%)", undefined, { timeout: 5000 });
    fireEvent.change(memory, { target: { value: "60" } });
    fireEvent.change(canvas.getByLabelText("Disk oversubscription (%)"), { target: { value: "250" } });
  },
};

export const MemoryAppliesDiskNeedsUpdate: Story = { args: { path: tenantPath("/hosts/hst_placeholder02/edit") } };

export const SupervisorNeedsUpdate: Story = { args: { path: tenantPath("/hosts/hst_placeholder06/edit") } };

export const StaleReport: Story = {
  args: {
    path: tenantPath("/hosts/hst_placeholder01/edit"),
    api: fakeApi({
      getHost: async () => ({ ...onlineHost(), presence: "Degraded", heardAt: "2026-11-15T12:40:00Z" }),
    }),
  },
};

export const Offline: Story = { args: { path: tenantPath("/hosts/hst_placeholder03/edit") } };
