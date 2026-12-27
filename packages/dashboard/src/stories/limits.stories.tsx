import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import type { TumpelApi } from "../api/port";
import type { KnownSignal } from "../limits";
import { fakeApi, NOW, StoryApp, tenantPath } from "./harness";
import {
  CONFIGURED_OWN,
  FREE_OWN,
  limitFakes,
  noClientSignals,
  recentSignals,
  tenantWideSignals,
  wakeTriggerSignals,
} from "./limits-fixtures";

type Viewer = "Owner" | "Member" | "Operator";

const limitsApi = (
  tier: "Free" | "Configured",
  viewer: Viewer,
  own: Parameters<typeof limitFakes>[1],
  signals: KnownSignal[],
): TumpelApi => {
  const base = fakeApi();
  return fakeApi({
    whoami: async () => {
      const me = await base.whoami();
      const role = viewer === "Member" ? "Member" : "Owner";
      return {
        ...me,
        tenant: { ...me.tenant, tier },
        principal: { ...me.principal, role },
        operator: viewer === "Operator",
      };
    },
    ...limitFakes(tier, own, signals),
  });
};

const LimitsStory = ({ path, api }: { path: string; api: () => TumpelApi }) => (
  <StoryApp path={tenantPath(path)} api={api()} />
);

const meta: Meta<typeof LimitsStory> = { title: "Dashboard/Limits", component: LimitsStory };
export default meta;

type Story = StoryObj<typeof LimitsStory>;

const overview = (signals: KnownSignal[], hash = ""): Story => ({
  args: { path: `/overview${hash}`, api: () => limitsApi("Configured", "Owner", CONFIGURED_OWN, signals) },
});

const settings = (card: string, api: () => TumpelApi, ...pressed: string[]): Story => ({
  args: { path: "/settings", api },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    (await page.findByText(card)).scrollIntoView();
    for (const name of pressed) await userEvent.click(page.getAllByRole("button", { name }).at(-1) ?? canvasElement);
  },
});

const TENANT = "Limits";
const DEPLOYMENT = "Limits of this deployment";

const configured = (viewer: Viewer) => () => limitsApi("Configured", viewer, CONFIGURED_OWN, recentSignals(NOW));

const WARNINGS = "#soft-limit-warnings";

export const Notice: Story = overview(recentSignals(NOW));

export const NoticeWithCalls: Story = overview(recentSignals(NOW), WARNINGS);

export const NoticeWholeTenant: Story = overview(tenantWideSignals(NOW), WARNINGS);

export const NoticeNoClient: Story = overview(noClientSignals(NOW), WARNINGS);

export const NoticeWakeTriggers: Story = overview(wakeTriggerSignals(NOW), WARNINGS);

export const TenantCard: Story = settings(TENANT, configured("Owner"));

export const TenantCardFree: Story = settings(TENANT, () => limitsApi("Free", "Owner", FREE_OWN, []));

export const TenantCardMember: Story = settings(TENANT, () => limitsApi("Configured", "Member", {}, []));

export const TenantEdit: Story = settings(TENANT, configured("Owner"), "Edit Host messages");

const wrongNumber = settings(TENANT, configured("Owner"), "Edit Writes");

export const TenantEditWrongNumber: Story = {
  ...wrongNumber,
  play: async (context) => {
    await wrongNumber.play?.(context);
    const page = within(context.canvasElement.ownerDocument.body);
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

export const TenantReset: Story = settings(TENANT, configured("Owner"), "Reset to the Configured defaults");

export const DeploymentCardOperator: Story = settings(DEPLOYMENT, configured("Operator"));

export const DeploymentCardReadOnly: Story = settings(DEPLOYMENT, configured("Owner"), "Configured ceiling");

export const DeploymentEdit: Story = settings(DEPLOYMENT, configured("Operator"), "Edit Writes");

export const DeploymentEditFree: Story = settings(DEPLOYMENT, configured("Operator"), "Free preset", "Edit Writes");

export const DeploymentEditCeiling: Story = settings(
  DEPLOYMENT,
  configured("Operator"),
  "Configured ceiling",
  "Edit Writes",
);
