import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Triggers/Schedule detail", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

export const Armed: Story = { args: { path: tenantPath("/triggers/trg_placeholder07") } };

export const Paused: Story = { args: { path: tenantPath("/triggers/trg_placeholder08") } };

export const Armed390Px: Story = {
  args: { path: tenantPath("/triggers/trg_placeholder07") },
  globals: { viewport: { value: "390-844", isRotated: false } },
};

export const Paused390Px: Story = {
  args: { path: tenantPath("/triggers/trg_placeholder08") },
  globals: { viewport: { value: "390-844", isRotated: false } },
};
