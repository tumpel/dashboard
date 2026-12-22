import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { PageHeader } from "../components/page-header";
import type { PrebuildSettings } from "../screens/prebuild/model";
import { PrebuildSettingsCard } from "../screens/prebuild/prebuild-settings";
import { MOBILE_390, Page } from "./prebuild-fixtures";

const SettingsPage = ({
  initial,
  isOwner,
  failSave = false,
}: {
  initial: PrebuildSettings;
  isOwner: boolean;
  failSave?: boolean;
}) => {
  const [settings, setSettings] = useState(initial);
  return (
    <Page>
      <PageHeader title="Settings" />
      <PrebuildSettingsCard
        settings={settings}
        isOwner={isOwner}
        onSave={async (patch) => {
          if (failSave) throw new Error("The control plane did not answer");
          setSettings({ ...settings, ...patch });
        }}
      />
    </Page>
  );
};

const meta: Meta<typeof SettingsPage> = { title: "Dashboard/Prebuilds/Settings", component: SettingsPage };
export default meta;

type Story = StoryObj<typeof SettingsPage>;

const DEFAULTS = { failureLimit: 10, keptBaseImages: 3, maxSecretSets: 100 };
const CHANGED = { failureLimit: 4, keptBaseImages: 3, maxSecretSets: 20 };

export const OwnerDefaults: Story = { args: { initial: DEFAULTS, isOwner: true } };
export const OwnerChanged: Story = { args: { initial: CHANGED, isOwner: true } };
export const MemberReadOnly: Story = { args: { initial: CHANGED, isOwner: false } };
export const OwnerEditing: Story = {
  args: { initial: CHANGED, isOwner: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole("button", { name: "Edit" }));
  },
};
export const OwnerSaveFailed: Story = {
  args: { initial: CHANGED, isOwner: true, failSave: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Edit" }));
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
