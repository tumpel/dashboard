import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { memoryApi } from "./box-memory-fixtures";
import { StoryApp, tenantPath } from "./harness";

const MemoryStory = ({ path }: { path: string }) => <StoryApp path={tenantPath(path)} api={memoryApi()} />;

const meta: Meta<typeof MemoryStory> = { title: "Dashboard/Memory", component: MemoryStory };
export default meta;

type Story = StoryObj<typeof MemoryStory>;

const START = "/sessions/new?persona=prs_builder&repo=owner/repo-name";
const PROMPT = "prompt=Fix+the+typo+on+the+pricing+page.";

const page = (path: string): Story => ({ args: { path } });

export const StartWithAPrompt: Story = page(`${START}&source=prompt&${PROMPT}`);

export const StartFromAnIssue: Story = page(`${START}&source=issue&issue=42&memory=2048`);

export const StartOutOfRange: Story = page(`${START}&source=prompt&${PROMPT}&memory=100000`);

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

export const QueuedChange: Story = page("/sessions/ses_queued?panel=details#memory");

const saveMemory =
  (mib: string): NonNullable<Story["play"]> =>
  async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("button", { name: "Change the memory of the first box" }));
    const field = await body.findByLabelText("Memory of the first box in MiB");
    await userEvent.clear(field);
    await userEvent.type(field, mib);
    await userEvent.click(body.getByRole("button", { name: "Save" }));
  };

export const QueuedTooLarge: Story = { ...Queued, play: saveMemory("60000") };

export const QueuedGotAHostFirst: Story = {
  ...page("/sessions/ses_taken?panel=details"),
  play: saveMemory("4096"),
};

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
