import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Personas/Crews", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Detail: Story = { args: { path: tenantPath("/personas/crews/crw_placeholder01") } };

export const Detail390Px: Story = { args: Detail.args, globals: MOBILE };

export const Edit: Story = { args: { path: tenantPath("/personas/crews/crw_placeholder01/edit") } };

export const Edit390Px: Story = { args: Edit.args, globals: MOBILE };
