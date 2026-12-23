import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { BoxMemoryDesign } from "./box-memory-design";

const meta: Meta<typeof BoxMemoryDesign> = { title: "Dashboard/Memory/Design", component: BoxMemoryDesign };
export default meta;

type Story = StoryObj<typeof BoxMemoryDesign>;

const START = "/sessions/new?persona=prs_builder&repo=owner/repo-name";
const PROMPT = "prompt=Fix+the+typo+on+the+pricing+page.";

const AGAIN =
  "/sessions/new?persona=prs_builder&repo=acme/web&source=prompt&model=claude-opus-5-6&memory=8192&prompt=Run+the+whole+browser+test+suite+and+fix+what+fails.";

const page = (path: string): Story => ({ args: { path } });

export const StartWithAPrompt: Story = page(`${START}&source=prompt&${PROMPT}`);

export const StartFromAnIssue: Story = page(`${START}&source=issue&issue=42&memory=2048`);

export const StartOutOfRange: Story = page(`${START}&source=prompt&${PROMPT}&memory=100000`);

export const StartAgain: Story = page(`${AGAIN}&replaces=ses_queued`);

export const StartAgainWhileItRuns: Story = page(`${AGAIN}&replaces=ses_running`);

export const Session: Story = page("/sessions/ses_steady?panel=details");

export const FullBox: Story = page("/sessions/ses_full?panel=details");

export const ManyTurns: Story = page("/sessions/ses_long?panel=details");

export const ChangeTheNextBox: Story = page("/sessions/ses_steady?panel=details#memory");

export const ChangeAfterAHeavierTurn: Story = page("/sessions/ses_grown?panel=details#memory");

export const ChangedWhileABoxIsUp: Story = page("/sessions/ses_changed?panel=details");

export const RanOut: Story = page("/sessions/ses_ranout");

export const RanOutStopping: Story = page("/sessions/ses_stopping");

export const RanOutDetails: Story = page("/sessions/ses_ranout?panel=details");

export const GroupLimitReached: Story = page("/sessions/ses_group");

export const GroupLimitReachedDetails: Story = page("/sessions/ses_group?panel=details");

export const Queued: Story = page("/sessions/ses_queued?panel=details");

export const Metrics: Story = page("/metrics/memory");

export const MetricsOfOnePersona: Story = {
  ...Metrics,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Show the repositories of Builder" }));
  },
};

export const MetricsHeaviestTurn: Story = {
  ...Metrics,
  play: async ({ canvasElement }) => {
    const heaviest = await within(canvasElement).findAllByRole("button", { name: /MiB$/ });
    await userEvent.click(heaviest[0] ?? canvasElement);
  },
};
