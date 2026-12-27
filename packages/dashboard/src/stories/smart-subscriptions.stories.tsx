import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { SmartSubscriptionsDesign, type SmartSubscriptionsDesignProps } from "./smart-subscriptions-design";
import { BUILT_IN } from "./smart-subscriptions-fixtures";

const meta: Meta<typeof SmartSubscriptionsDesign> = {
  title: "Dashboard/SmartSubscriptions/Design",
  component: SmartSubscriptionsDesign,
};
export default meta;

type Story = StoryObj<typeof SmartSubscriptionsDesign>;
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

const settings = (args: Omit<SmartSubscriptionsDesignProps, "path"> = {}, play: Play = showCard): Story => ({
  args: { path: "/settings", ...args },
  play,
});

export const Setting: Story = settings();

export const SettingEdit: Story = settings({}, openSheet);

export const SettingWithFinishedTurns: Story = settings({ listed: [...BUILT_IN, "TurnCompleted"] });

export const SettingNothingChosen: Story = settings({ listed: ["TurnFailed", "SessionFailed"] });

export const SettingSaveFailed: Story = settings({ saveFails: true }, async (context) => {
  await openSheet(context);
  const body = inBody(context.canvasElement);
  await userEvent.click(body.getByRole("checkbox", { name: /Another foreman's work is paused/ }));
  await body.findByRole("button", { name: "Retry" });
});

export const SettingAsAMember: Story = settings({ member: true });

export const SettingLoading: Story = settings({ read: "Loading" }, async () => undefined);

export const SettingNotLoaded: Story = settings({ read: "Failed" }, async () => undefined);

export const SettingFromANewerVersion: Story = settings({ listed: [...BUILT_IN, "Unrecognised"] }, openSheet);

const scrollTo =
  (heading: string): Play =>
  async ({ canvasElement }) => {
    (await inBody(canvasElement).findByRole("heading", { name: heading })).scrollIntoView();
  };

const session = (sessionId: string, heading = "Conditions of the foreman", args = {}): Story => ({
  args: { path: `/sessions/${sessionId}?panel=details`, ...args },
  play: scrollTo(heading),
});

export const ConditionHolds: Story = session("ses_done");

export const NothingHoldsAndItGoesOn: Story = session("ses_goes_on");

export const NothingHoldsAndNoNextTurn: Story = session("ses_no_next");

export const Unsure: Story = session("ses_unsure");

export const NotCheckedYet: Story = session("ses_fresh");

export const LongConditions: Story = session("ses_shared");

export const CheckedLongAgo: Story = session("ses_old");

export const VerdictsLoading: Story = session("ses_done", undefined, { read: "Loading" });

export const VerdictsNotLoaded: Story = session("ses_done", undefined, { read: "Failed" });

export const FromANewerVersion: Story = session("ses_newer");

export const ManyEvents: Story = session("ses_busy", "Events");

export const TriggerCouldNotWakeIt: Story = session("ses_no_next", "Events");

export const AskedAQuestion: Story = session("ses_asking", "Events");

export const ForemanSubscription: Story = session("ses_foreman", "Subscription");
