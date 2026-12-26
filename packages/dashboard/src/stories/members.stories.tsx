import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { fakeApi, memberWhoami, never, problem, StoryApp, tenantPath } from "./harness";
import { MEMBERS } from "./member-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Members/MemberList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Owner: Story = {
  args: { path: tenantPath("/members") },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const stamps = await page.findAllByText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(stamps).toHaveLength(2);
    expect(page.queryByText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/)).toBeNull();
  },
};

export const Owner390Px: Story = { args: { path: tenantPath("/members") }, globals: MOBILE };

export const MemberView: Story = {
  args: { path: tenantPath("/members"), api: fakeApi({ whoami: memberWhoami }) },
};

export const MemberView390Px: Story = {
  args: { path: tenantPath("/members"), api: fakeApi({ whoami: memberWhoami }) },
  globals: MOBILE,
};

export const Loading: Story = {
  args: { path: tenantPath("/members"), api: fakeApi({ listMembers: never, listInvitationPage: never }) },
  play: async ({ canvasElement }) => {
    const invite = await within(canvasElement).findByRole("button", { name: "Invite" });
    await userEvent.click(invite);
    const dialog = await within(document.body).findByRole("dialog");
    await within(dialog).findByText("Invite to Tenant name");
  },
};

export const NoOpenInvites: Story = {
  args: {
    path: tenantPath("/members"),
    api: fakeApi({ listInvitationPage: async () => ({ items: [], nextCursor: null }) }),
  },
};

export const NoOpenInvites390Px: Story = {
  args: {
    path: tenantPath("/members"),
    api: fakeApi({ listInvitationPage: async () => ({ items: [], nextCursor: null }) }),
  },
  globals: MOBILE,
};

const LONG_EMAIL = "a-person-with-a-very-long-email-address-that-keeps-going-and-going@example.com";

export const LongEmails390Px: Story = {
  args: {
    path: tenantPath("/members"),
    api: fakeApi({
      listMembers: async () =>
        MEMBERS.map((member, index) => (index === 0 ? { ...member, email: LONG_EMAIL } : member)),
    }),
  },
  globals: MOBILE,
  play: async ({ canvasElement }) => {
    const email = await within(canvasElement).findByText(LONG_EMAIL);
    const table = email.closest("[data-mobile-table]");
    expect(table).toBeInstanceOf(HTMLElement);
    if (!(table instanceof HTMLElement)) return;
    expect(table.scrollWidth).toBeLessThanOrEqual(table.clientWidth + 1);
  },
};

const ListError: Story = {
  args: {
    path: tenantPath("/members"),
    api: fakeApi({
      listMembers: () =>
        Promise.reject(
          problem(
            500,
            "InvalidRequest",
            "Members did not load",
            "Members_list answered 500.",
            "Retry. If it keeps failing, report it with the time shown.",
          ),
        ),
    }),
  },
};

export { ListError as Error };
