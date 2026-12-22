import type { Meta, StoryObj } from "@storybook/react-vite";
import { CrewsDesign } from "./crews-design";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const meta: Meta<typeof CrewsDesign> = { title: "Design/Crews", component: CrewsDesign };
export default meta;

type Story = StoryObj<typeof CrewsDesign>;

export const CrewsList: Story = { args: { path: "/crews" } };
export const CrewsList390Px: Story = { args: CrewsList.args, globals: MOBILE };

export const NoCrewsYet: Story = { args: { path: "/crews", crews: [] } };
export const NoCrewsYet390Px: Story = { args: NoCrewsYet.args, globals: MOBILE };

export const ActiveWork: Story = { args: { path: "/crews/crw_release" } };
export const ActiveWork390Px: Story = { args: ActiveWork.args, globals: MOBILE };

export const PausedWork: Story = { args: { path: "/crews/crw_docs?work=Paused" } };
export const PausedWork390Px: Story = { args: PausedWork.args, globals: MOBILE };

export const NoWork: Story = { args: { path: "/crews/crw_deps" } };
export const NoWork390Px: Story = { args: NoWork.args, globals: MOBILE };

export const WorkPanel: Story = { args: { path: "/crews/crw_release#sub_release" } };
export const WorkPanel390Px: Story = { args: WorkPanel.args, globals: MOBILE };

export const RosterPanel: Story = { args: { path: "/crews/crw_release#roster" } };
export const RosterPanel390Px: Story = { args: RosterPanel.args, globals: MOBILE };

export const SideBar: Story = { args: { path: "/crews" } };
export const SideBar390Px: Story = { args: { path: "/crews#more" }, globals: MOBILE };
