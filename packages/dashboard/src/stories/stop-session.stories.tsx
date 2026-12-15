import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { fakeApi, problem, SESSIONS, StoryApp, tenantPath } from "./harness";
import { QUEUED, turnId } from "./session-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Sessions/StopSession", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const turnPath = (sessionId: string, rest = "") =>
  tenantPath(`/sessions/${sessionId}/turns/${turnId(sessionId, 3)}${rest}`);

export const Confirm: Story = { args: { path: turnPath("ses_4", "#stop") } };

export const Stopping: Story = {
  args: {
    path: turnPath("ses_4"),
    api: fakeApi({
      getSession: async (sessionId) => {
        const session = SESSIONS.find((item) => item.sessionId === sessionId);
        if (session === undefined) throw new Error(`No story session ${sessionId}; add it to SESSIONS in harness.tsx`);
        return { ...session, state: "Stopping" };
      },
    }),
  },
};

export const ConfirmRunning: Story = { args: { path: turnPath("ses_1", "#stop") } };

export const Refused: Story = {
  args: {
    path: turnPath("ses_1", "#stop"),
    api: fakeApi({
      stopSession: () =>
        Promise.reject(
          problem(
            409,
            "TurnInFlight",
            "Stop refused: TurnInFlight",
            "Turn 3 is running on a host whose supervisor is too old to cancel a turn.",
            "Wait for the turn to finish, then stop again.",
          ),
        ),
    }),
  },
  play: async () => {
    await userEvent.click(await within(document.body).findByRole("button", { name: "Cancel turn and stop" }));
  },
};

export const ConfirmQueued: Story = {
  args: {
    path: tenantPath(`/sessions/${QUEUED.sessionId}/turns/${QUEUED.lastTurnId}#stop`),
    api: fakeApi({ getSession: async () => QUEUED, listTurns: async () => [QUEUED.lastTurn] }),
  },
};

export const StartedBeforeConfirm: Story = {
  args: {
    path: tenantPath(`/sessions/${QUEUED.sessionId}/turns/${QUEUED.lastTurnId}#stop`),
    api: fakeApi({
      getSession: async () => QUEUED,
      listTurns: async () => [QUEUED.lastTurn],
      stopSession: async () => ({
        ...QUEUED,
        hostId: "hst_placeholder01",
        boxId: "box_ses_queued",
        state: "Stopping",
      }),
    }),
  },
  play: async () => {
    const page = within(document.body);
    const dialog = within(await page.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Stop session" }));
    await page.findByText("Stopping. Tumpel takes the last snapshot, then removes the box.");
  },
};

export const Confirm390Px: Story = { ...Confirm, globals: MOBILE };
