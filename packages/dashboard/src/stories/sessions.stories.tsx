import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { fakeApi, never, problem, SESSIONS, StoryApp, tenantPath } from "./harness";
import { QUEUED, QUEUED_FAILED } from "./session-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Sessions/SessionList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Default: Story = { args: { path: tenantPath("/sessions") } };

export const Default390Px: Story = {
  args: { path: tenantPath("/sessions") },
  globals: MOBILE,
};

const byState = async (query: { state?: string }) =>
  SESSIONS.filter((session) => query.state === undefined || session.state === query.state);

export const FilteredByState: Story = {
  args: {
    path: tenantPath("/sessions?state=Running"),
    api: fakeApi({ listSessions: byState }),
  },
};

export const FilteredByState390Px: Story = {
  args: {
    path: tenantPath("/sessions?state=Running"),
    api: fakeApi({ listSessions: byState }),
  },
  globals: MOBILE,
};

export const FilteredByStates: Story = {
  args: {
    path: tenantPath("/sessions?state=Stopped&state=Suspended"),
    api: fakeApi({ listSessions: byState }),
  },
};

export const FilteredByStates390Px: Story = {
  args: {
    path: tenantPath("/sessions?state=Stopped&state=Suspended"),
    api: fakeApi({ listSessions: byState }),
  },
  globals: MOBILE,
};

export const Loading: Story = {
  args: { path: tenantPath("/sessions"), api: fakeApi({ listSessions: never, listHosts: never, listPersonas: never }) },
};

export const Empty: Story = {
  args: { path: tenantPath("/sessions"), api: fakeApi({ listSessions: async () => [] }) },
};

export const Empty390Px: Story = {
  args: { path: tenantPath("/sessions"), api: fakeApi({ listSessions: async () => [] }) },
  globals: MOBILE,
};

const ListError: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({
      listSessions: () =>
        Promise.reject(
          problem(
            400,
            "InvalidRequest",
            "Sessions did not load",
            "Sessions_list refused the request.",
            "Retry. If it keeps failing, report it with the time shown.",
          ),
        ),
    }),
  },
};

export { ListError as Error };

export const Queued: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({ listSessions: async () => [QUEUED, QUEUED_FAILED, ...SESSIONS] }),
  },
};

export const Queued390Px: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({ listSessions: async () => [QUEUED, QUEUED_FAILED, ...SESSIONS] }),
  },
  globals: MOBILE,
};

export const ArchiveMixedSelection: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({
      listSessions: async () => [QUEUED, ...SESSIONS.filter((session) => session.sessionId === "ses_6")],
      archiveSession: async (sessionId) => {
        if (sessionId === QUEUED.sessionId) return QUEUED;
        const session = SESSIONS.find((item) => item.sessionId === sessionId);
        if (session === undefined) throw new Error(`No story session ${sessionId}; add it to SESSIONS in harness.tsx`);
        return { ...session, state: "Archived" };
      },
    }),
  },
  play: async () => {
    const page = within(document.body);
    await userEvent.click(await page.findByRole("checkbox", { name: "Select ses_queued" }));
    await userEvent.click(page.getByRole("checkbox", { name: "Select ses_6" }));
    await userEvent.click(page.getByRole("button", { name: "Archive selected" }));
    const dialog = within(await page.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Archive 2" }));
    await page.findByText("Tumpel deleted the queued starts. Their prompts never ran.");
  },
};
