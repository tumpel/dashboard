import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Members/RevokeInvitation", component: StoryApp };
export default meta;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Confirm: StoryObj<typeof StoryApp> = {
  args: { path: tenantPath("/members") },
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Revoke" }));
  },
};

export const Confirm390Px: StoryObj<typeof StoryApp> = { ...Confirm, globals: MOBILE };
