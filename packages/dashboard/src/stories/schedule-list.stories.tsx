import type { Meta, StoryObj } from "@storybook/react-vite";
import { ScheduleListDesign } from "./schedule-design";

const meta: Meta<typeof ScheduleListDesign> = {
  title: "Dashboard/Triggers/Schedule list",
  component: ScheduleListDesign,
};
export default meta;

type Story = StoryObj<typeof ScheduleListDesign>;

export const Wide: Story = {};

export const At390Px: Story = {
  globals: { viewport: { value: "iphone12", isRotated: false } },
};
