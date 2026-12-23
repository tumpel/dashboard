import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { DeploymentLimitsCard, TenantLimitsCard } from "./limits-cards";
import { LimitsDesign } from "./limits-design";
import { DEPLOYMENT_LIMITS, SIGNALS, TENANT_LIMITS, TENANT_WIDE_SIGNALS } from "./limits-fixtures";
import { LimitNotice } from "./limits-notice";

const meta: Meta<typeof LimitsDesign> = { title: "Dashboard/Limits/Design", component: LimitsDesign };
export default meta;

type Story = StoryObj<typeof LimitsDesign>;

const ownerCards = (
  <>
    <TenantLimitsCard initial={TENANT_LIMITS} signals={SIGNALS} isOwner />
    <DeploymentLimitsCard initial={DEPLOYMENT_LIMITS} isOperator={false} />
  </>
);

const overview = (notice: Story["args"]): Story => ({ args: { path: "/overview", cards: ownerCards, ...notice } });

const settings = (cards: Story["args"]): Story => ({
  args: { path: "/settings", notice: <LimitNotice signals={SIGNALS} />, ...cards },
});

export const Notice: Story = overview({ notice: <LimitNotice signals={SIGNALS} /> });

export const NoticeWithCalls: Story = overview({ notice: <LimitNotice signals={SIGNALS} open /> });

export const NoticeWholeTenant: Story = overview({ notice: <LimitNotice signals={TENANT_WIDE_SIGNALS} open /> });

export const TenantCard: Story = settings({
  cards: <TenantLimitsCard initial={TENANT_LIMITS} signals={SIGNALS} isOwner />,
});

export const TenantCardMember: Story = settings({
  cards: <TenantLimitsCard initial={DEPLOYMENT_LIMITS.configured} signals={[]} isOwner={false} />,
});

export const TenantEdit: Story = settings({
  cards: <TenantLimitsCard initial={TENANT_LIMITS} signals={SIGNALS} isOwner editing="writes" />,
});

export const TenantEditWrongNumber: Story = {
  ...TenantEdit,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const [softRate] = await page.findAllByLabelText("A minute");
    if (softRate === undefined) throw new Error("The writes form has no rate field; add one to the soft value.");
    await userEvent.clear(softRate);
    await userEvent.type(softRate, "60");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect(await page.findByText("Nothing saved. Correct the marked numbers first.")).toBeVisible();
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
