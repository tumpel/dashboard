import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Hosts/HostDetail", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Default: Story = { args: { path: tenantPath("/hosts/hst_placeholder01") } };

export const Default390Px: Story = { args: { path: tenantPath("/hosts/hst_placeholder01") }, globals: MOBILE };

export const UpdateFailed: Story = { args: { path: tenantPath("/hosts/hst_placeholder02") } };

export const NoReport: Story = { args: { path: tenantPath("/hosts/hst_placeholder04") } };

export const Revoked: Story = { args: { path: tenantPath("/hosts/hst_placeholder05") } };

export const SupervisorNeedsUpdate: Story = { args: { path: tenantPath("/hosts/hst_placeholder06") } };
