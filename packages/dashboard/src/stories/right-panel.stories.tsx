import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import { Facts } from "../components/facts";
import { PanelSection } from "../components/panel-section";
import { ReadSection } from "../components/read-section";
import { StateLabel } from "../components/state-label";
import { Button } from "../components/ui/button";
import { RightPanel } from "../shell/right-panel";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const CrewPanel = ({ width }: { width?: "third" | "two-thirds" }) => {
  const [open, setOpen] = useState(true);
  const [fields, setFields] = useState<Record<string, string>>({
    Name: "Release crew",
    Goal: "Every open release issue is closed and the notes are published.",
  });
  return (
    <div className="p-4 md:p-8">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Details and actions
      </Button>
      {open && (
        <RightPanel title="Release crew" description="owner/repo-name" width={width} onClose={() => setOpen(false)}>
          <ReadSection title="Work" description="How the foreman wakes up, and for how long.">
            <Facts
              facts={{
                State: <StateLabel state="Active" />,
                Repository: "owner/repo-name",
                Branch: <span className="font-mono text-xs">feat/a-long-branch-name-that-wraps-in-a-narrow-panel</span>,
                Ends: "Tomorrow at 18:00",
              }}
            />
          </ReadSection>
          <PanelSection
            title="Goal"
            description="What the crew works toward."
            fields={fields}
            onSave={(name, value) => setFields((current) => ({ ...current, [name]: value }))}
          />
          <ReadSection title="Actions" description="Pause the crew to stop new events.">
            <Button variant="secondary" className="justify-self-start">
              Pause the crew
            </Button>
          </ReadSection>
        </RightPanel>
      )}
    </div>
  );
};

const meta: Meta<typeof CrewPanel> = { title: "Dashboard/Components/RightPanel", component: CrewPanel };
export default meta;

type Story = StoryObj<typeof CrewPanel>;

const edit: Story["play"] = async ({ canvasElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit" }));
};

export const Default: Story = {};
export const Default390Px: Story = { globals: MOBILE };
export const TwoThirds: Story = { args: { width: "two-thirds" } };
export const Editing: Story = { play: edit };
export const Editing390Px: Story = { play: edit, globals: MOBILE };
