import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeApi, StoryApp, tenantPath } from "./harness";
import { QUEUED_FAILED, turnId } from "./session-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Sessions/ArchiveSession", component: StoryApp };
export default meta;

export const Confirm: StoryObj<typeof StoryApp> = {
  args: { path: tenantPath(`/sessions/ses_6/turns/${turnId("ses_6", 3)}#archive`) },
};

export const ConfirmQueued: StoryObj<typeof StoryApp> = {
  args: {
    path: tenantPath(`/sessions/${QUEUED_FAILED.sessionId}/turns/${QUEUED_FAILED.lastTurnId}#archive`),
    api: fakeApi({ getSession: async () => QUEUED_FAILED, listTurns: async () => [QUEUED_FAILED.lastTurn] }),
  },
};
