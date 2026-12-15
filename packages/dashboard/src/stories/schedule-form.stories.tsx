import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, screen } from "storybook/test";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Triggers/Schedule form", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const pickSchedule = async (): Promise<void> => {
  fireEvent.change(await screen.findByLabelText("Source"), {
    target: { value: "Schedule" },
  });
};

const pickOnceForSession = async (): Promise<void> => {
  await pickSchedule();
  fireEvent.click(await screen.findByRole("button", { name: "Once" }));
  fireEvent.change(screen.getByLabelText("Target"), { target: { value: "Session" } });
};

const pickHandover = async (): Promise<void> => {
  await pickSchedule();
  fireEvent.change(await screen.findByLabelText("Target"), { target: { value: "Handover" } });
};

export const CronWithPreview: Story = { args: { path: tenantPath("/triggers/new") }, play: pickSchedule };

export const At: Story = { args: { path: tenantPath("/triggers/new") }, play: pickOnceForSession };

export const HandoverTarget: Story = { args: { path: tenantPath("/triggers/new") }, play: pickHandover };

export const Edit: Story = { args: { path: tenantPath("/triggers/trg_placeholder07/edit") } };

export const Edit390Px: Story = { args: Edit.args, globals: MOBILE };

export const CronWithPreview390Px: Story = { ...CronWithPreview, globals: MOBILE };

export const At390Px: Story = { ...At, globals: MOBILE };

export const HandoverTarget390Px: Story = { ...HandoverTarget, globals: MOBILE };
