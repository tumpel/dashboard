import type { Meta, StoryObj } from "@storybook/react-vite";
import { answeredForeman, crewApi } from "./crew-fixtures";
import { problem, StoryApp, tenantPath } from "./harness";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const meta: Meta<typeof StoryApp> = {
  title: "Dashboard/Crews",
  component: StoryApp,
  render: ({ path, api = crewApi() }) => <StoryApp path={path} api={api} />,
};
export default meta;

type Story = StoryObj<typeof StoryApp>;

export const Crews: Story = { args: { path: tenantPath("/crews") } };
export const Crews390Px: Story = { args: Crews.args, globals: MOBILE };

export const BusyCrew: Story = { args: { path: tenantPath("/crews/crw_shop") } };
export const BusyCrew390Px: Story = { args: BusyCrew.args, globals: MOBILE };

export const AnsweredWork: Story = {
  args: { path: tenantPath("/crews/crw_shop"), api: crewApi({ overrides: { getSession: answeredForeman } }) },
};
export const AnsweredWork390Px: Story = { args: AnsweredWork.args, globals: MOBILE };

export const OneWork: Story = { args: { path: tenantPath("/crews/crw_shop#sub_sizes") } };
export const OneWork390Px: Story = { args: OneWork.args, globals: MOBILE };

export const FailingCrew: Story = { args: { path: tenantPath("/crews/crw_docs") } };
export const FailingCrew390Px: Story = { args: FailingCrew.args, globals: MOBILE };

export const EndedWork: Story = { args: { path: tenantPath("/crews/crw_shop?work=Ended") } };
export const EndedWork390Px: Story = { args: EndedWork.args, globals: MOBILE };

export const CrewWithoutWork: Story = { args: { path: tenantPath("/crews/crw_deps") } };
export const CrewWithoutWork390Px: Story = { args: CrewWithoutWork.args, globals: MOBILE };

export const Roster: Story = { args: { path: tenantPath("/crews/crw_shop#roster") } };
export const Roster390Px: Story = { args: Roster.args, globals: MOBILE };

export const WorkDetails: Story = { args: { path: tenantPath("/crews/crw_shop#work-sub_release") } };
export const WorkDetails390Px: Story = { args: WorkDetails.args, globals: MOBILE };

export const CrewsWithoutReports: Story = {
  args: { path: tenantPath("/crews"), api: crewApi({ withReports: false }) },
};
export const CrewsWithoutReports390Px: Story = { args: CrewsWithoutReports.args, globals: MOBILE };

export const BusyCrewWithoutReports: Story = {
  args: { path: tenantPath("/crews/crw_shop"), api: crewApi({ withReports: false }) },
};
export const BusyCrewWithoutReports390Px: Story = { args: BusyCrewWithoutReports.args, globals: MOBILE };

export const NoCrewsYet: Story = {
  args: {
    path: tenantPath("/crews"),
    api: crewApi({ overrides: { listCrews: async () => ({ items: [], nextCursor: null }) } }),
  },
};
export const NoCrewsYet390Px: Story = { args: NoCrewsYet.args, globals: MOBILE };

export const MoreSheet390Px: Story = { args: { path: tenantPath("/crews#more") }, globals: MOBILE };

export const OlderControlPlane: Story = {
  args: {
    path: tenantPath("/crews/crw_shop"),
    api: crewApi({
      overrides: {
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
      },
    }),
  },
};
export const OlderControlPlane390Px: Story = { args: OlderControlPlane.args, globals: MOBILE };

export const Edit: Story = { args: { path: tenantPath("/crews/crw_shop/edit") } };
export const Edit390Px: Story = { args: Edit.args, globals: MOBILE };
