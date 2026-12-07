import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, screen } from "storybook/test";
import { ApiFailure } from "../api/port";
import { fakeApi, memberWhoami, never, problem, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Triggers", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

export const List: Story = { args: { path: tenantPath("/triggers") } };

export const ListAsMember: Story = { args: { path: tenantPath("/triggers"), api: fakeApi({ whoami: memberWhoami }) } };

export const Empty: Story = {
  args: { path: tenantPath("/triggers"), api: fakeApi({ listTriggers: async () => [] }) },
};

export const Loading: Story = {
  args: { path: tenantPath("/triggers"), api: fakeApi({ listTriggers: never }) },
};

export const RefusalsExpired: Story = {
  args: {
    path: tenantPath("/triggers"),
    api: fakeApi({
      listEvents: () =>
        Promise.reject(
          new ApiFailure({
            kind: "Problem",
            status: 410,
            problem: {
              code: "EventCursorExpired",
              title: "Event cursor expired",
              detail: "The event cursor expired.",
              fix: "Read the current state of what you follow, then read events again without afterEventId",
              oldestEventId: 1204,
            },
          }),
        ),
    }),
  },
};

export const Runs: Story = { args: { path: tenantPath("/triggers/trg_placeholder01") } };

export const New: Story = { args: { path: tenantPath("/triggers/new") } };

export const Edit: Story = { args: { path: tenantPath("/triggers/trg_placeholder01/edit") } };

export const EditConnectorTrigger: Story = { args: { path: tenantPath("/triggers/trg_placeholder05/edit") } };

export const NewConnectorTrigger: Story = {
  args: { path: tenantPath("/triggers/new") },
  play: async () => {
    fireEvent.change(await screen.findByLabelText("Source", undefined, { timeout: 5000 }), {
      target: { value: "con_placeholder02" },
    });
  },
};

export const ConnectorTriggerRuns: Story = { args: { path: tenantPath("/triggers/trg_placeholder05") } };

export const Test: Story = { args: { path: tenantPath("/triggers/trg_placeholder01/edit#test") } };

export const TestTargetedConnectorTrigger: Story = {
  args: { path: tenantPath("/triggers/trg_placeholder06/edit#test") },
};

export const ReadOnlyForMember: Story = {
  args: { path: tenantPath("/triggers/trg_placeholder01/edit#test"), api: fakeApi({ whoami: memberWhoami }) },
};

export const SaveRefused: Story = {
  args: {
    path: tenantPath("/triggers/trg_placeholder01/edit"),
    api: fakeApi({
      updateTrigger: () =>
        Promise.reject(
          problem(
            422,
            "ModelUnsupported",
            "Model not supported",
            "Codex does not run claude-opus-5-5; it runs gpt-5.5-codex.",
            "Pick a model the persona's harness runs.",
          ),
        ),
    }),
  },
};
