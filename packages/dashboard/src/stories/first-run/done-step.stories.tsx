import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeApi, PERSONAS, SECRET_SETS, StoryApp } from "../harness";
import { personaSummary } from "../summaries";
import { allDone, setupPath, THREE_DONE } from "./fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/FirstRun/DoneStep", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const AllDone: Story = { args: { path: setupPath("done"), api: allDone() } };

export const AllDone390Px: Story = { args: { path: setupPath("done"), api: allDone() }, globals: MOBILE };

export const StepsLeft: Story = { args: { path: setupPath("done"), api: fakeApi(THREE_DONE) } };

export const AllDoneWithVibe: Story = {
  args: {
    path: setupPath("done"),
    api: allDone({
      listPersonas: async () => PERSONAS.filter((persona) => persona.harness === "MistralAgent").map(personaSummary),
      listSecretSets: async () => SECRET_SETS.filter((set) => set.secretSetId === "sst_placeholder04"),
    }),
  },
};
