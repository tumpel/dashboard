import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { ConfigurationPage } from "../screens/prebuild/configuration-page";
import { TENANT_ID } from "./harness";
import {
  ACTIVE,
  BUILD_DONE,
  BUILD_FAILED,
  BUILD_RUNNING,
  FAILED,
  FAILED_LOG,
  FAILING,
  FAILING_BASE_GONE,
  INACTIVE,
  MOBILE_390,
  Page,
  PENDING,
  RUNNING_LOG,
  SECRET_SETS,
} from "./prebuild-fixtures";

const Configuration = (props: ComponentProps<typeof ConfigurationPage>) => (
  <Page>
    <ConfigurationPage {...props} />
  </Page>
);

const meta: Meta<typeof Configuration> = { title: "Dashboard/Prebuilds/Configuration", component: Configuration };
export default meta;

type Story = StoryObj<typeof Configuration>;

const LOG_URL = `/t/${TENANT_ID}/sessions/ses_placeholder01`;

const base: ComponentProps<typeof ConfigurationPage> = {
  tenantId: TENANT_ID,
  configuration: ACTIVE,
  build: BUILD_DONE,
  failure: null,
  log: [],
  logUrl: LOG_URL,
  secretSets: SECRET_SETS,
  failureLimit: 10,
  isOwner: true,
  status: { onSet: () => undefined, pending: null, error: null },
  edit: { onSave: () => undefined, error: null },
  offboard: { isPending: false, error: null, reset: () => undefined, onConfirm: () => undefined },
};

const buildFailure = {
  prebuildId: "pbd_failed",
  tenantId: TENANT_ID,
  phase: "Build" as const,
  detail: "onCreateCommand npm ci exited with code 1.",
  fix: "Attach the secret set that holds the registry token, then set Active.",
  createdAt: Date.parse("2026-12-21T10:04:00+01:00"),
};

export const Active: Story = { args: base };
export const Pending: Story = { args: { ...base, configuration: PENDING, build: BUILD_RUNNING, log: RUNNING_LOG } };
export const Inactive: Story = { args: { ...base, configuration: INACTIVE } };
export const FailingConfigInvalid: Story = {
  args: { ...base, configuration: FAILING, build: BUILD_DONE },
};
export const FailingBaseImageGone: Story = { args: { ...base, configuration: FAILING_BASE_GONE } };
export const FailedWithLog: Story = {
  args: { ...base, configuration: FAILED, build: BUILD_FAILED, failure: buildFailure, log: FAILED_LOG },
};
export const Member: Story = {
  args: { ...base, configuration: FAILED, build: BUILD_FAILED, failure: buildFailure, log: FAILED_LOG, isOwner: false },
};
export const Editing: Story = { args: { ...base, initialPanel: "edit" } };
export const Offboarding: Story = { args: { ...base, initialPanel: "offboard" } };

export const Active390Px: Story = { ...Active, globals: MOBILE_390 };
export const Pending390Px: Story = { ...Pending, globals: MOBILE_390 };
export const FailingConfigInvalid390Px: Story = { ...FailingConfigInvalid, globals: MOBILE_390 };
export const FailedWithLog390Px: Story = { ...FailedWithLog, globals: MOBILE_390 };
export const Member390Px: Story = { ...Member, globals: MOBILE_390 };
export const Editing390Px: Story = { ...Editing, globals: MOBILE_390 };
export const Offboarding390Px: Story = { ...Offboarding, globals: MOBILE_390 };
