import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import type { TumpelApi } from "../api/port";
import { design2Api, loseConnection } from "./design-2-api";
import { fakeAuth, StoryApp, TENANT_ID, tenantPath } from "./harness";

const ANONYMOUS = fakeAuth({
  signedInTenants: () => [{ tenantId: TENANT_ID, tenantName: "Your tenant", email: "Your account" }],
});

const Page = ({
  open,
  withReports,
  overrides,
}: {
  open: string;
  withReports?: boolean;
  overrides?: Partial<TumpelApi>;
}) => <StoryApp path={tenantPath(open)} api={design2Api({ withReports, overrides })} auth={ANONYMOUS} />;

const meta: Meta<typeof Page> = { title: "Design 2", component: Page };
export default meta;

type Story = StoryObj<typeof Page>;
const page = (open: string, rest: Partial<Story["args"]> = {}): Story => ({ args: { open, ...rest } });

export const Sessions = page("/sessions");
export const SessionsFailed = page("/sessions?state=Failed");
export const SessionsSearch = page("/sessions?q=coupon");
export const LongTurn = page("/sessions/ses_coupon");
export const Running = page("/sessions/ses_dates");
export const Foreman = page("/sessions/ses_foreman_release");
export const Waiting = page("/sessions/ses_waiting");
export const Failed = page("/sessions/ses_pages");
export const Cancelled = page("/sessions/ses_images");
export const OldSession = page("/sessions/ses_old");
export const WeakTitle = page("/sessions/ses_weak");
export const LostConnection = page("/sessions/ses_dates", { overrides: { followEvents: loseConnection(1_000) } });
export const Details = page("/sessions/ses_dates?panel=details");
export const PausedForeman = page("/sessions/ses_foreman_paid");
export const AnswerTheForeman = page("/sessions/ses_foreman_paid?crew=crw_shop&crewWork=sub_paid#answer");
export const FromACrew = page("/sessions/ses_dates?crew=crw_shop&crewWork=sub_release");
export const OnlyCommands = page("/sessions/ses_slips/turns/trn_ses_slips_0");
export const FoldedPrompt = page("/sessions/ses_slips");
export const OutOfMemory = page("/sessions/ses_guide_a");
export const PausedDetails = page("/sessions/ses_foreman_paid?panel=details");
export const Crews = page("/crews");
export const BusyCrew = page("/crews/crw_shop");
export const BusyCrewWithoutReports = page("/crews/crw_shop", { withReports: false });
export const CrewsWithoutReports = page("/crews", { withReports: false });
export const OneWork = page("/crews/crw_shop#sub_sizes");
export const FailingCrew = page("/crews/crw_docs");
export const CrewWithoutWork = page("/crews/crw_deps");
export const EndedWork = page("/crews/crw_shop?work=Ended");
export const Roster = page("/crews/crw_shop#roster");
export const WorkDetails = page("/crews/crw_shop#work-sub_release");

export const LongBrief = page("/sessions/ses_coupon/turns/trn_ses_coupon_0");

const open = async (name: RegExp) => userEvent.click(await within(document.body).findByRole("button", { name }));

export const OpenCommands: Story = { ...OnlyCommands, play: () => open(/^Worked 16 min/) };

export const Answered: Story = {
  ...AnswerTheForeman,
  play: async () => {
    const page = within(document.body);
    await userEvent.type(await page.findByLabelText(/prompt$/), "Show me the list first.");
    await open(/^Send$/);
  },
};

export const OpenSteps: Story = { ...LongBrief, play: () => open(/^Worked .* 3 failed/) };

export const OpenCall: Story = {
  ...Failed,
  play: async () => {
    await open(/^Worked 1 h, /);
    await open(/Build the index for all/);
  },
};

export const OpenEvents: Story = { ...Foreman, play: () => open(/^Show the full prompt/) };
