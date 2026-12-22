import type { Meta, StoryObj } from "@storybook/react-vite";
import { type LabelledState, StateLabel } from "../components/state-label";

const SESSION: LabelledState[] = [
  "Queued",
  "Starting",
  "Running",
  "Idle",
  "Suspended",
  "Stopping",
  "Stopped",
  "Failed",
  "Archived",
  "Unknown",
];
const TURN: LabelledState[] = ["Offered", "Running", "Completed", "Failed"];
const SUBSCRIPTION: LabelledState[] = ["Active", "Paused", "Ended", "Unrecognised"];

const States = () => (
  <div className="grid justify-items-start gap-6 p-4 md:p-8">
    {Object.entries({ Session: SESSION, Turn: TURN, Subscription: SUBSCRIPTION }).map(([kind, states]) => (
      <section key={kind} className="grid gap-2">
        <h2 className="text-sm font-label">{kind}</h2>
        <div className="flex flex-wrap gap-2">
          {states.map((state) => (
            <StateLabel key={state} state={state} />
          ))}
        </div>
      </section>
    ))}
  </div>
);

const meta: Meta<typeof States> = { title: "Dashboard/Components/StateLabel", component: States };
export default meta;

type Story = StoryObj<typeof States>;

export const Default: Story = {};
export const Default390Px: Story = { globals: { viewport: { value: "390-844", isRotated: false } } };
