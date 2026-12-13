import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Triggers/Schedule list", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

export const Wide: Story = { args: { path: tenantPath("/triggers") } };

export const At390Px: Story = {
  args: { path: tenantPath("/triggers") },
  globals: { viewport: { value: "390-844", isRotated: false } },
};
