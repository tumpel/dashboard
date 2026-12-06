import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, within } from "storybook/test";
import { StoryApp, tenantPath } from "./harness";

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
