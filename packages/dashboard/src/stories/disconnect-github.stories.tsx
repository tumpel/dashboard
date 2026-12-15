import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Connections/DisconnectGitHub", component: StoryApp };
export default meta;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Confirm: StoryObj<typeof StoryApp> = {
  args: { path: tenantPath("/connections#disconnect-github-41000001") },
};

export const Confirm390Px: StoryObj<typeof StoryApp> = { ...Confirm, globals: MOBILE };
