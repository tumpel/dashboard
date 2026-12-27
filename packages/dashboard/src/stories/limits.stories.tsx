import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { DeploymentLimitsCard, TenantLimitsCard } from "./limits-cards";
import { LimitsDesign } from "./limits-design";
import {
  DEPLOYMENT_LIMITS,
  FREE_TENANT_LIMITS,
  type LimitSignal,
  NO_CLIENT_SIGNALS,
  SIGNALS,
  TENANT_LIMITS,
  TENANT_WIDE_SIGNALS,
} from "./limits-fixtures";
import { LimitNotice, WARNINGS_HASH } from "./limits-notice";

const meta: Meta<typeof LimitsDesign> = { title: "Dashboard/Limits/Design", component: LimitsDesign };
export default meta;

type Story = StoryObj<typeof LimitsDesign>;

const ownerCards = (
  <>
    <TenantLimitsCard tier="Configured" initial={TENANT_LIMITS} signals={SIGNALS} isOwner />
    <DeploymentLimitsCard initial={DEPLOYMENT_LIMITS} isOperator={false} />
  </>
);

const overview = (signals: LimitSignal[], hash = ""): Story => ({
  args: { path: `/overview${hash}`, notice: <LimitNotice signals={signals} />, cards: ownerCards },
});

const settings = (cards: Story["args"]): Story => ({
  args: { path: "/settings", notice: <LimitNotice signals={SIGNALS} />, ...cards },
});

export const Notice: Story = overview(SIGNALS);

export const NoticeWithCalls: Story = overview(SIGNALS, `#${WARNINGS_HASH}`);

export const NoticeWholeTenant: Story = overview(TENANT_WIDE_SIGNALS, `#${WARNINGS_HASH}`);

export const NoticeNoClient: Story = overview(NO_CLIENT_SIGNALS, `#${WARNINGS_HASH}`);

export const TenantCard: Story = settings({
  cards: <TenantLimitsCard tier="Configured" initial={TENANT_LIMITS} signals={SIGNALS} isOwner />,
});

export const TenantCardFree: Story = settings({
  cards: <TenantLimitsCard tier="Free" initial={FREE_TENANT_LIMITS} signals={[]} isOwner />,
});

export const TenantCardMember: Story = settings({
  cards: <TenantLimitsCard tier="Configured" initial={DEPLOYMENT_LIMITS.configured} signals={[]} isOwner={false} />,
});

export const TenantEdit: Story = settings({
  cards: <TenantLimitsCard tier="Configured" initial={TENANT_LIMITS} signals={SIGNALS} isOwner editing="hostFrames" />,
});

export const TenantEditWrongNumber: Story = {
  ...settings({
    cards: <TenantLimitsCard tier="Configured" initial={TENANT_LIMITS} signals={SIGNALS} isOwner editing="writes" />,
  }),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const [softRate] = await page.findAllByLabelText("Per minute");
    if (softRate === undefined) throw new Error("The writes form has no rate field; add one to the soft value.");
    await userEvent.clear(softRate);
    await userEvent.type(softRate, "60");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect(softRate).toHaveFocus();
    await expect(softRate).toHaveValue("60");
    await expect(softRate).toHaveAccessibleDescription("Enter 40 or less, or raise the hard number too.");
  },
};

export const DeploymentCardOperator: Story = settings({
  cards: <DeploymentLimitsCard initial={DEPLOYMENT_LIMITS} isOperator />,
});

export const DeploymentCardReadOnly: Story = settings({
  cards: <DeploymentLimitsCard initial={DEPLOYMENT_LIMITS} isOperator={false} profile="ceiling" />,
});

export const DeploymentEdit: Story = settings({
  cards: <DeploymentLimitsCard initial={DEPLOYMENT_LIMITS} isOperator editing="writes" />,
});

export const DeploymentEditFree: Story = settings({
  cards: <DeploymentLimitsCard initial={DEPLOYMENT_LIMITS} isOperator profile="free" editing="writes" />,
});

export const DeploymentEditCeiling: Story = settings({
  cards: <DeploymentLimitsCard initial={DEPLOYMENT_LIMITS} isOperator profile="ceiling" editing="writes" />,
});
