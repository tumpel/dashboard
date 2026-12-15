import type { Meta, StoryObj } from "@storybook/react-vite";
import { toast } from "sonner";
import { notifyUpdate } from "../shell/app-shell";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Shell/Toast", component: StoryApp };
export default meta;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Success: StoryObj<typeof StoryApp> = {
  args: { path: tenantPath("/hosts") },
  play: async () => {
    toast("host-a revoked. Its connection is closed.");
  },
};

export const UpdateNotice: StoryObj<typeof StoryApp> = {
  args: { path: tenantPath("/sessions") },
  play: async () => {
    notifyUpdate(["StateFromANewerControlPlane"]);
  },
};

export const Success390Px: StoryObj<typeof StoryApp> = { ...Success, globals: MOBILE };
