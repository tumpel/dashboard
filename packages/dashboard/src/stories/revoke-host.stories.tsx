import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, within } from "storybook/test";
import { fakeApi, HOSTS, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Hosts/RevokeHost", component: StoryApp };
export default meta;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Confirm: StoryObj<typeof StoryApp> = { args: { path: tenantPath("/hosts/hst_placeholder01#revoke") } };

const host = HOSTS.find((item) => item.hostId === "hst_placeholder01");
if (host === undefined) throw new Error("The revoke stories need host-a in HOSTS.");
const MULTILINE_NAME = "build runner\r\nrack 12\nrow 4";
const FIFTY_LINE_NAME = `${"x\n".repeat(49)}x`;

export const MultilineName: StoryObj<typeof StoryApp> = {
  args: {
    path: tenantPath("/hosts/hst_placeholder01#revoke"),
    api: fakeApi({ getHost: async () => ({ ...host, name: MULTILINE_NAME }) }),
  },
  play: async () => {
    const page = within(document.body);
    const field = await page.findByRole("textbox");
    fireEvent.change(field, { target: { value: MULTILINE_NAME.replaceAll("\r\n", "\n") } });
    await expect(page.getByRole("button", { name: "Revoke host" })).toBeEnabled();
  },
};

export const FiftyLines: StoryObj<typeof StoryApp> = {
  args: {
    path: tenantPath("/hosts/hst_placeholder01#revoke"),
    api: fakeApi({
      getHost: async () => ({ ...host, name: FIFTY_LINE_NAME }),
      revokeHost: async () => ({ ...host, name: FIFTY_LINE_NAME, state: "Revoked" }),
    }),
  },
};

export const Confirm390Px: StoryObj<typeof StoryApp> = { ...Confirm, globals: MOBILE };
