import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { BoxMemoryDesign } from "./box-memory-design";

const meta: Meta<typeof BoxMemoryDesign> = { title: "Dashboard/Memory/Design", component: BoxMemoryDesign };
export default meta;

type Story = StoryObj<typeof BoxMemoryDesign>;

const START = "/sessions/new?persona=prs_builder&repo=owner/repo-name";
const PROMPT = "prompt=Fix+the+typo+on+the+pricing+page.";

const page = (path: string): Story => ({ args: { path } });

export const StartWithAPrompt: Story = page(`${START}&source=prompt&${PROMPT}`);

export const StartFromAnIssue: Story = { args: { path: `${START}&source=issue&issue=42`, typedMemory: "2048" } };

export const StartOutOfRange: Story = {
  args: { path: `${START}&source=prompt&${PROMPT}`, typedMemory: "100000" },
};

export const Session: Story = page("/sessions/ses_steady?panel=details");

export const ChangeTheNextBox: Story = page("/sessions/ses_steady?panel=details#memory");

export const ChangedWhileABoxIsUp: Story = page("/sessions/ses_changed?panel=details");

export const RanOut: Story = page("/sessions/ses_ranout");

export const RanOutDetails: Story = page("/sessions/ses_ranout?panel=details");

export const Queued: Story = page("/sessions/ses_queued?panel=details");

export const Metrics: Story = page("/metrics/memory");

export const MetricsOfOnePersona: Story = {
  ...Metrics,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Show the repositories of Builder" }));
  },
};
