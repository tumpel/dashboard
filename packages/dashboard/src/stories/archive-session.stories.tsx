import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { fakeApi, StoryApp, tenantPath } from "./harness";
import { QUEUED_FAILED, turnFakes, turnId } from "./session-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Sessions/ArchiveSession", component: StoryApp };
export default meta;

export const Confirm: StoryObj<typeof StoryApp> = {
  args: { path: tenantPath(`/sessions/ses_6/turns/${turnId("ses_6", 3)}#archive`) },
};

export const ConfirmQueued: StoryObj<typeof StoryApp> = {
  args: {
    path: tenantPath(`/sessions/${QUEUED_FAILED.sessionId}/turns/${QUEUED_FAILED.lastTurnId}#archive`),
    api: fakeApi({ getSession: async () => QUEUED_FAILED, ...turnFakes([QUEUED_FAILED.lastTurn]) }),
  },
};

export const StartedBeforeConfirm: StoryObj<typeof StoryApp> = {
  args: {
    path: tenantPath(`/sessions/${QUEUED_FAILED.sessionId}/turns/${QUEUED_FAILED.lastTurnId}#archive`),
    api: fakeApi({
      getSession: async () => QUEUED_FAILED,
      ...turnFakes([QUEUED_FAILED.lastTurn]),
      archiveSession: async () => ({
        ...QUEUED_FAILED,
        hostId: "hst_placeholder01",
        boxId: "box_ses_queued_failed",
        state: "Archived",
      }),
    }),
  },
  play: async () => {
    const page = within(document.body);
    const dialog = within(await page.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Archive" }));
    await page.findByText(/^This session is archived\. The next prompt starts it on a fresh box/);
  },
};
