import type { Meta, StoryObj } from "@storybook/react-vite";
import { answeredTurns, crewApi } from "./crew-fixtures";
import { problem, StoryApp, tenantPath } from "./harness";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const meta: Meta<typeof StoryApp> = {
  title: "Dashboard/Crews",
  component: StoryApp,
  render: ({ path, api = crewApi() }) => <StoryApp path={path} api={api} />,
};
export default meta;

type Story = StoryObj<typeof StoryApp>;

export const List: Story = { args: { path: tenantPath("/crews") } };
export const List390Px: Story = { args: List.args, globals: MOBILE };

export const NoCrewsYet: Story = {
  args: { path: tenantPath("/crews"), api: crewApi({ listCrews: async () => ({ items: [], nextCursor: null }) }) },
};
export const NoCrewsYet390Px: Story = { args: NoCrewsYet.args, globals: MOBILE };

export const ActiveWork: Story = { args: { path: tenantPath("/crews/crw_release") } };
export const ActiveWork390Px: Story = { args: ActiveWork.args, globals: MOBILE };

export const PausedWork: Story = { args: { path: tenantPath("/crews/crw_docs?work=Paused") } };
export const PausedWork390Px: Story = { args: PausedWork.args, globals: MOBILE };

export const AnsweredWork: Story = {
  args: { path: tenantPath("/crews/crw_docs?work=Paused"), api: crewApi({ listOlderTurns: answeredTurns }) },
};
export const AnsweredWork390Px: Story = { args: AnsweredWork.args, globals: MOBILE };

export const UnreadPause: Story = {
  args: {
    path: tenantPath("/crews/crw_docs?work=Paused"),
    api: crewApi({
      listOlderTurns: () =>
        Promise.reject(problem(429, "RateLimited", "Too many requests", "Wait a minute.", "Try again")),
    }),
  },
};
export const UnreadPause390Px: Story = { args: UnreadPause.args, globals: MOBILE };

export const EndedWork: Story = { args: { path: tenantPath("/crews/crw_release?work=Ended") } };
export const EndedWork390Px: Story = { args: EndedWork.args, globals: MOBILE };

export const NoWork: Story = { args: { path: tenantPath("/crews/crw_deps") } };
export const NoWork390Px: Story = { args: NoWork.args, globals: MOBILE };

export const WorkPanel: Story = { args: { path: tenantPath("/crews/crw_release#work-sub_release") } };
export const WorkPanel390Px: Story = { args: WorkPanel.args, globals: MOBILE };

export const RosterPanel: Story = { args: { path: tenantPath("/crews/crw_release#roster") } };
export const RosterPanel390Px: Story = { args: RosterPanel.args, globals: MOBILE };

export const MoreSheet390Px: Story = { args: { path: tenantPath("/crews#more") }, globals: MOBILE };

export const OlderControlPlane: Story = {
  args: {
    path: tenantPath("/crews/crw_release"),
    api: crewApi({
      listSubscriptions: () =>
        Promise.reject(
          problem(
            400,
            "InvalidRequest",
            "Invalid list query",
            'subscriptions.list refused the query: body: Unrecognized key: "crewId"',
            "Use a listed order",
          ),
        ),
    }),
  },
};
export const OlderControlPlane390Px: Story = { args: OlderControlPlane.args, globals: MOBILE };

export const Edit: Story = { args: { path: tenantPath("/crews/crw_release/edit") } };
export const Edit390Px: Story = { args: Edit.args, globals: MOBILE };
