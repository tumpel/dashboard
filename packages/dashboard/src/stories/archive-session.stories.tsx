import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { fakeApi, StoryApp, tenantPath } from "./harness";
import { QUEUED_FAILED, turnId } from "./session-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Sessions/ArchiveSession", component: StoryApp };
export default meta;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Confirm: StoryObj<typeof StoryApp> = {
  args: { path: tenantPath(`/sessions/ses_6/turns/${turnId("ses_6", 3)}#archive`) },
};

export const ConfirmQueued: StoryObj<typeof StoryApp> = {
  args: {
    path: tenantPath(`/sessions/${QUEUED_FAILED.sessionId}/turns/${QUEUED_FAILED.lastTurnId}#archive`),
    api: fakeApi({ getSession: async () => QUEUED_FAILED, listTurns: async () => [QUEUED_FAILED.lastTurn] }),
  },
};

export const StartedBeforeConfirm: StoryObj<typeof StoryApp> = {
  args: {
    path: tenantPath(`/sessions/${QUEUED_FAILED.sessionId}/turns/${QUEUED_FAILED.lastTurnId}#archive`),
    api: fakeApi({
      getSession: async () => QUEUED_FAILED,
      listTurns: async () => [QUEUED_FAILED.lastTurn],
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
    await page.findByText("Archived. The transcript stays readable.");
  },
};

export const Confirm390Px: StoryObj<typeof StoryApp> = { ...Confirm, globals: MOBILE };
