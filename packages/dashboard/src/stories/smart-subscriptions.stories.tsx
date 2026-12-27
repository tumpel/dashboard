import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import type { SubscriptionSettings, TumpelApi } from "../api/port";
import { memberWhoami, never, StoryApp, tenantPath, unreachable, WAKE_DEFAULTS } from "./harness";
import { designApi } from "./session-page-fakes";
import { ARBITERS, SMART, SMART_SESSIONS, WAKING_TRIGGER } from "./smart-subscriptions-fixtures";

const eventsOf: TumpelApi["listEvents"] = async ({ sessionId = "", afterEventId = 0 }) => {
  const events = (SMART[sessionId]?.events ?? []).filter(({ eventId }) => eventId > afterEventId);
  return { events, lastEventId: Math.max(afterEventId, ...events.map(({ eventId }) => eventId)) };
};

const smartApi = (overrides: Partial<TumpelApi>): TumpelApi => {
  const api = designApi(SMART_SESSIONS, {
    listArbiters: async () => ARBITERS,
    listTriggers: async () => [WAKING_TRIGGER],
    listEvents: eventsOf,
    ...overrides,
  });
  return {
    ...api,
    getSessionView: async (sessionId) => ({
      ...(await api.getSessionView(sessionId)),
      triggers: { items: sessionId === WAKING_TRIGGER.sessionId ? [WAKING_TRIGGER] : [], nextCursor: null },
      smartSubscription: SMART[sessionId]?.subscription,
    }),
  };
};

const SmartSubscriptionsStory = ({ path, api = {} }: { path: string; api?: Partial<TumpelApi> }) => (
  <StoryApp path={tenantPath(path)} api={smartApi(api)} />
);

const meta: Meta<typeof SmartSubscriptionsStory> = {
  title: "Dashboard/SmartSubscriptions",
  component: SmartSubscriptionsStory,
};
export default meta;

type Story = StoryObj<typeof SmartSubscriptionsStory>;
type Play = NonNullable<Story["play"]>;

const inBody = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

const showCard: Play = async ({ canvasElement }) => {
  const title = await inBody(canvasElement).findByText("What wakes a foreman");
  title.closest("[data-slot=card]")?.scrollIntoView({ block: "center" });
};

const openSheet: Play = async (context) => {
  await showCard(context);
  const body = inBody(context.canvasElement);
  const card = (await body.findByText("What wakes a foreman")).closest<HTMLElement>("[data-slot=card]");
  if (card === null) throw new Error("The setting is not in a card");
  await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
  await body.findByRole("dialog");
};

const settings = (api: Partial<TumpelApi> = {}, play: Play = showCard): Story => ({
  args: { path: "/settings", api },
  play,
});

const listing = (events: SubscriptionSettings["events"]): Partial<TumpelApi> => ({
  getSubscriptionSettings: async () => ({ events }),
});

const fails = (operation: string) => () => Promise.reject(unreachable(operation));

export const Setting: Story = settings();

export const SettingEdit: Story = settings({}, openSheet);

export const SettingWithFinishedTurns: Story = settings(listing([...WAKE_DEFAULTS, "TurnCompleted"]));

export const SettingNothingChosen: Story = settings(listing(["TurnFailed", "SessionFailed"]));

export const SettingSaveFailed: Story = settings(
  { setSubscriptionSettings: fails("SubscriptionSettings_set") },
  async (context) => {
    await openSheet(context);
    const body = inBody(context.canvasElement);
    await userEvent.click(body.getByRole("checkbox", { name: /Another foreman's work is paused/ }));
    await body.findByRole("button", { name: "Retry" });
  },
);

export const SettingAsAMember: Story = settings({ whoami: memberWhoami });

export const SettingLoading: Story = settings({ getSubscriptionSettings: never }, async () => undefined);

export const SettingNotLoaded: Story = settings(
  { getSubscriptionSettings: fails("SubscriptionSettings_get") },
  async () => undefined,
);

export const SettingFromANewerVersion: Story = settings(listing([...WAKE_DEFAULTS, "Unrecognised"]), openSheet);

const scrollTo =
  (heading: string): Play =>
  async ({ canvasElement }) => {
    (await inBody(canvasElement).findByRole("heading", { name: heading })).scrollIntoView();
  };

const session = (sessionId: string, heading = "Conditions of the foreman", api: Partial<TumpelApi> = {}): Story => ({
  args: { path: `/sessions/${sessionId}?panel=details`, api },
  play: scrollTo(heading),
});

export const ConditionHolds: Story = session("ses_done");

export const NothingHoldsAndItGoesOn: Story = session("ses_goes_on");

export const NothingHoldsAndNoNextTurn: Story = session("ses_no_next");

export const Unsure: Story = session("ses_unsure");

export const NotCheckedYet: Story = session("ses_fresh");

export const LongConditions: Story = session("ses_shared");

export const CheckedLongAgo: Story = session("ses_old");

export const VerdictsLoading: Story = session("ses_done", undefined, { listEvents: never });

export const VerdictsNotLoaded: Story = session("ses_done", undefined, { listEvents: fails("Events_list") });

export const FromANewerVersion: Story = session("ses_newer");

export const ManyEvents: Story = session("ses_busy", "Events");

export const TriggerCouldNotWakeIt: Story = session("ses_no_next", "Events");

export const AskedAQuestion: Story = session("ses_asking", "Events");

export const ForemanSubscription: Story = session("ses_foreman", "Subscription");

export const ForemanSubscriptionNothingChosen: Story = session("ses_quiet", "Subscription");
