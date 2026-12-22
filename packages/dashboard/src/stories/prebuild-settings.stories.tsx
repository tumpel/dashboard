import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { fakeApi, memberWhoami, problem, StoryApp, tenantPath } from "./harness";
import { MOBILE_390 } from "./prebuild-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Prebuilds/Settings", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const SETTINGS_PATH = tenantPath("/settings");

const getPrebuildSettings = async () => ({ failureLimit: 4, keptBaseImages: 3, maxSecretSets: 20 });

const openLimits = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement.ownerDocument.body);
  await canvas.findByText("Limits for every repository's prebuilds in this tenant.");
  const edit = canvas.getAllByRole("button", { name: "Edit" }).at(-1);
  if (edit === undefined) throw new Error("The prebuild limits have no Edit button; add it to the settings card");
  await waitFor(() => expect(edit).toBeEnabled());
  await userEvent.click(edit);
  return canvas;
};

export const OwnerDefaults: Story = { args: { path: SETTINGS_PATH } };
export const OwnerChanged: Story = { args: { path: SETTINGS_PATH, api: fakeApi({ getPrebuildSettings }) } };
export const MemberReadOnly: Story = {
  args: { path: SETTINGS_PATH, api: fakeApi({ getPrebuildSettings, whoami: memberWhoami }) },
};
export const OwnerEditing: Story = {
  args: OwnerChanged.args,
  play: async ({ canvasElement }) => {
    await openLimits(canvasElement);
  },
};
export const OwnerSaveFailed: Story = {
  args: {
    path: SETTINGS_PATH,
    api: fakeApi({
      getPrebuildSettings,
      updatePrebuildSettings: async () => {
        throw problem(503, "StorageFailed", "Limits not saved", "The change did not save.", "Try again.");
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await openLimits(canvasElement);
    const field = await canvas.findByLabelText("Failed builds before Failed");
    await userEvent.clear(field);
    await userEvent.type(field, "6");
    await userEvent.tab();
    await expect(await canvas.findByRole("button", { name: "Retry" })).toBeVisible();
  },
};

export const OwnerChanged390Px: Story = { ...OwnerChanged, globals: MOBILE_390 };
export const MemberReadOnly390Px: Story = { ...MemberReadOnly, globals: MOBILE_390 };
export const OwnerEditing390Px: Story = { ...OwnerEditing, globals: MOBILE_390 };
export const OwnerSaveFailed390Px: Story = { ...OwnerSaveFailed, globals: MOBILE_390 };
