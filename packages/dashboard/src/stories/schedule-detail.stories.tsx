import type { Meta, StoryObj } from "@storybook/react-vite";
import { ScheduleDetailDesign } from "./schedule-design";

const meta: Meta<typeof ScheduleDetailDesign> = {
  title: "Dashboard/Triggers/Schedule detail",
  component: ScheduleDetailDesign,
};
export default meta;

type Story = StoryObj<typeof ScheduleDetailDesign>;

export const Armed: Story = {};

export const Paused: Story = { args: { initiallyPaused: true } };

export const Armed390Px: Story = {
  globals: { viewport: { value: "iphone12", isRotated: false } },
};

export const Paused390Px: Story = {
  args: { initiallyPaused: true },
  globals: { viewport: { value: "iphone12", isRotated: false } },
};
