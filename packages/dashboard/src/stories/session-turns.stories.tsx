import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import type { Session, TumpelApi } from "../api/port";
import { StoryApp, tenantPath } from "./harness";
import { designApi } from "./session-page-fakes";
import { PAID_ASKED, SHOP_SESSIONS } from "./session-turns-fixtures";

const shopApi = (overrides: Partial<TumpelApi>): TumpelApi => {
  const base = designApi(SHOP_SESSIONS);
  return {
    ...base,
    listEvents: async ({ sessionId, afterEventId = 0 }) =>
      sessionId === PAID_ASKED.sessionId && afterEventId < PAID_ASKED.eventId
        ? { events: [PAID_ASKED], lastEventId: PAID_ASKED.eventId }
        : { events: [], lastEventId: afterEventId },
    getCrew: async (crewId) => ({ ...(await base.getCrew("crw_placeholder01")), crewId, name: "Shop crew" }),
    ...overrides,
  };
};

const archivedApi = designApi(
  SHOP_SESSIONS.map((designed) => ({ ...designed, session: { ...designed.session, state: "Archived" } as Session })),
);

const Page = ({ open, api = {} }: { open: string; api?: Partial<TumpelApi> }) => (
  <StoryApp path={tenantPath(`/sessions/${open}`)} api={shopApi(api)} />
);

const meta: Meta<typeof Page> = { title: "Dashboard/Sessions/Turns", component: Page };
export default meta;

type Story = StoryObj<typeof Page>;

const press = async (name: RegExp) => userEvent.click(await within(document.body).findByRole("button", { name }));

export const LongTurn: Story = { args: { open: "ses_coupon" } };
export const LongBrief: Story = { args: { open: "ses_coupon/turns/trn_ses_coupon_0" } };
export const OpenSteps: Story = { ...LongBrief, play: () => press(/^Worked .* 3 failed/) };
export const Failed: Story = { args: { open: "ses_pages" } };
export const OpenCall: Story = {
  ...Failed,
  play: async () => {
    await press(/^Worked 1 h, /);
    await press(/Build the index for all/);
  },
};
export const OnlyCommands: Story = { args: { open: "ses_slips/turns/trn_ses_slips_0" } };
export const OpenCommands: Story = { ...OnlyCommands, play: () => press(/^Worked 16 min/) };
export const Running: Story = { args: { open: "ses_dates" } };
export const Waiting: Story = { args: { open: "ses_waiting" } };
export const FoldedPrompt: Story = { args: { open: "ses_slips" } };
export const Cancelled: Story = { args: { open: "ses_images" } };
export const OutOfMemory: Story = { args: { open: "ses_guide_a" } };
export const Foreman: Story = { args: { open: "ses_foreman_release" } };
export const OpenEvents: Story = { ...Foreman, play: () => press(/^Show the full prompt/) };
export const Details: Story = { args: { open: "ses_dates?panel=details" } };
export const PausedForeman: Story = { args: { open: "ses_foreman_paid" } };
export const PausedDetails: Story = { args: { open: "ses_foreman_paid?panel=details" } };
export const ArchivedPausedForeman: Story = {
  args: {
    open: "ses_foreman_paid",
    api: { getSession: archivedApi.getSession, getSessionView: archivedApi.getSessionView },
  },
};
export const AnswerTheForeman: Story = {
  args: { open: "ses_foreman_paid?crew=crw_shop&crewWork=sub_paid#answer" },
};
export const FromACrew: Story = { args: { open: "ses_dates?crew=crw_shop&crewWork=sub_release" } };
export const OldSession: Story = { args: { open: "ses_old" } };

const loseConnection: TumpelApi["followEvents"] = (listener) => {
  const timer = setTimeout(() => listener.onLost(), 1_000);
  return {
    setTranscriptFollows: (sessions) => listener.onTranscript({ event: "TranscriptFollowing", sessions }),
    stop: () => clearTimeout(timer),
  };
};

export const LostConnection: Story = { args: { open: "ses_dates", api: { followEvents: loseConnection } } };
