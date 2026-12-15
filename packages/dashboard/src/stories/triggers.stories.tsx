import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, screen } from "storybook/test";
import { ApiFailure, type Trigger } from "../api/port";
import { fakeApi, memberWhoami, never, problem, StoryApp, TENANT_ID, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Triggers", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const List: Story = { args: { path: tenantPath("/triggers") } };

export const List390Px: Story = { args: List.args, globals: MOBILE };

const LONG_NAME = "wake-foreman-pr-12-check-suite-a-particularly-long-trigger-name-that-keeps-going";

const longNameTrigger: Trigger = {
  triggerId: "trg_placeholder01",
  tenantId: TENANT_ID,
  name: LONG_NAME,
  source: { kind: "GitHub", event: "pull_request", conditions: [{ field: "action", values: ["closed"] }] },
  personaId: "prs_placeholder01",
  model: "claude-opus-5-5",
  prompt: "Review the merged change.",
  principalId: "prn_placeholder01",
  createdAt: Date.parse("2026-11-10T09:30:00+01:00"),
  updatedAt: Date.parse("2026-11-10T09:30:00+01:00"),
};

export const LongName390Px: Story = {
  args: {
    path: tenantPath("/triggers"),
    api: fakeApi({ listTriggers: async () => [longNameTrigger] }),
  },
  globals: MOBILE,
};

export const ListAsMember: Story = { args: { path: tenantPath("/triggers"), api: fakeApi({ whoami: memberWhoami }) } };

export const Empty: Story = {
  args: { path: tenantPath("/triggers"), api: fakeApi({ listTriggers: async () => [] }) },
};

export const Empty390Px: Story = { args: Empty.args, globals: MOBILE };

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

export const Runs390Px: Story = { args: Runs.args, globals: MOBILE };

export const New: Story = { args: { path: tenantPath("/triggers/new") } };

export const New390Px: Story = { args: New.args, globals: MOBILE };

export const Edit: Story = { args: { path: tenantPath("/triggers/trg_placeholder01/edit") } };

export const Edit390Px: Story = { args: Edit.args, globals: MOBILE };

export const EditConnectorTrigger: Story = { args: { path: tenantPath("/triggers/trg_placeholder05/edit") } };

export const EditConnectorTrigger390Px: Story = { args: EditConnectorTrigger.args, globals: MOBILE };

export const NewConnectorTrigger: Story = {
  args: { path: tenantPath("/triggers/new") },
  play: async () => {
    fireEvent.change(await screen.findByLabelText("Source", undefined, { timeout: 5000 }), {
      target: { value: "con_placeholder02" },
    });
  },
};

export const ConnectorTriggerRuns: Story = { args: { path: tenantPath("/triggers/trg_placeholder05") } };

export const ConnectorTriggerRuns390Px: Story = { args: ConnectorTriggerRuns.args, globals: MOBILE };

export const Test: Story = { args: { path: tenantPath("/triggers/trg_placeholder01/edit#test") } };

export const Test390Px: Story = { args: Test.args, globals: MOBILE };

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
