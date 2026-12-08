import type { Meta, StoryObj } from "@storybook/react-vite";
import { ScheduleTriggerFormDesign } from "./schedule-design";

const meta: Meta<typeof ScheduleTriggerFormDesign> = {
  title: "Dashboard/Triggers/Schedule form",
  component: ScheduleTriggerFormDesign,
};
export default meta;

type Story = StoryObj<typeof ScheduleTriggerFormDesign>;

export const CronWithPreview: Story = {};

export const At: Story = { args: { initialWhen: "At", initialTarget: "Session" } };

export const HandoverTarget: Story = { args: { initialTarget: "Handover" } };

export const CronWithPreview390Px: Story = {
  globals: { viewport: { value: "iphone12", isRotated: false } },
};

export const At390Px: Story = {
  args: { initialWhen: "At", initialTarget: "Session" },
  globals: { viewport: { value: "iphone12", isRotated: false } },
};

export const HandoverTarget390Px: Story = {
  args: { initialTarget: "Handover" },
  globals: { viewport: { value: "iphone12", isRotated: false } },
};
