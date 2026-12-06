import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, within } from "storybook/test";
import { fakeApi, HOSTS, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Hosts/RemoveHost", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const confirmFor =
  (name: string): Story["play"] =>
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    fireEvent.click(await canvas.findByRole("button", { name: `Remove ${name}` }, { timeout: 5000 }));
  };

export const OnlineHost: Story = { args: { path: tenantPath("/hosts") }, play: confirmFor("host-a") };

export const RevokedHost: Story = { args: { path: tenantPath("/hosts") }, play: confirmFor("host-old") };

const LONG_NAME = "build-runner-".padEnd(100, "x");

export const LongName: Story = {
  args: {
    path: tenantPath("/hosts"),
    api: fakeApi({
      listHosts: async () => HOSTS.map((host, index) => (index === 0 ? { ...host, name: LONG_NAME } : host)),
    }),
  },
  play: confirmFor(LONG_NAME),
};
