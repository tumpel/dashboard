import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/SecretSets/SecretSetDetail", component: StoryApp };
export default meta;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Expired: StoryObj<typeof StoryApp> = { args: { path: tenantPath("/secrets/sst_placeholder01") } };

export const MistralKey: StoryObj<typeof StoryApp> = { args: { path: tenantPath("/secrets/sst_placeholder04") } };

export const Expired390Px: StoryObj<typeof StoryApp> = { ...Expired, globals: MOBILE };
