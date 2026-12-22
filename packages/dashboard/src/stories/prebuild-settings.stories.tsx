import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { PageHeader } from "../components/page-header";
import { PrebuildSettingsCard } from "../screens/prebuild/prebuild-settings";
import { MOBILE_390, Page } from "./prebuild-fixtures";

const SettingsPage = (props: ComponentProps<typeof PrebuildSettingsCard>) => (
  <Page>
    <PageHeader title="Settings" />
    <PrebuildSettingsCard {...props} />
  </Page>
);

const meta: Meta<typeof SettingsPage> = { title: "Dashboard/Prebuilds/Settings", component: SettingsPage };
export default meta;

type Story = StoryObj<typeof SettingsPage>;

const DEFAULTS = { failureLimit: 10, keptBaseImages: 3, maxSecretSets: 100 };
const CHANGED = { failureLimit: 4, keptBaseImages: 3, maxSecretSets: 20 };

const onSave = async () => undefined;

export const OwnerDefaults: Story = { args: { settings: DEFAULTS, isOwner: true, onSave } };
export const OwnerChanged: Story = { args: { settings: CHANGED, isOwner: true, onSave } };
export const MemberReadOnly: Story = { args: { settings: CHANGED, isOwner: false, onSave } };
export const OwnerEditing: Story = { args: { settings: CHANGED, isOwner: true, onSave, initialEditing: true } };
export const OwnerSaveFailed: Story = {
  args: { settings: CHANGED, isOwner: true, onSave, initialEditing: true, initialFailedKey: "failureLimit" },
};

export const OwnerChanged390Px: Story = { ...OwnerChanged, globals: MOBILE_390 };
export const MemberReadOnly390Px: Story = { ...MemberReadOnly, globals: MOBILE_390 };
export const OwnerEditing390Px: Story = { ...OwnerEditing, globals: MOBILE_390 };
export const OwnerSaveFailed390Px: Story = { ...OwnerSaveFailed, globals: MOBILE_390 };
