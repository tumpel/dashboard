import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { userEvent, within } from "storybook/test";
import { OnboardingWizard } from "../screens/prebuild/onboarding-wizard";
import { TENANT_ID } from "./harness";
import { MOBILE_390, Page, PREVIEW, PREVIEW_FINDINGS, SECRET_SETS } from "./prebuild-fixtures";

const template = (prebuildTemplateId: string, label: string) => ({
  prebuildTemplateId,
  prebuildTemplateVersion: 1,
  label,
});

const NODE = template("node-npm", "Node with npm");
const TEMPLATES = [NODE, template("rust-cargo", "Rust with Cargo"), template("python-uv", "Python with uv")];

const Wizard = (props: ComponentProps<typeof OnboardingWizard>) => (
  <Page>
    <OnboardingWizard {...props} />
  </Page>
);

const meta: Meta<typeof Wizard> = { title: "Dashboard/Prebuilds/Onboarding", component: Wizard };
export default meta;

type Story = StoryObj<typeof Wizard>;

const base: ComponentProps<typeof OnboardingWizard> = {
  tenantId: TENANT_ID,
  initialStep: 0,
  initialDraft: {
    repository: "owner/repo-name",
    branch: "main",
    secretSetIds: [],
    automaticBuilds: true,
    rebuildOnBaseImageChange: true,
  },
  defaultBranchOf: () => "main",
  check: { kind: "Ready", preview: PREVIEW },
  secretSets: SECRET_SETS,
  maxSecretSets: 100,
  refusal: null,
  pullRequest: { onOpen: () => undefined, onCheckAgain: () => undefined, pending: false, error: null },
  onboarding: false,
  onCheck: () => undefined,
  onOnboard: () => undefined,
  onExit: () => undefined,
};

export const Repository: Story = { args: base };
export const Checking: Story = { args: { ...base, initialStep: 1, check: { kind: "Checking" } } };
export const CheckPassed: Story = { args: { ...base, initialStep: 1 } };
export const CheckFindings: Story = {
  args: { ...base, initialStep: 1, check: { kind: "Invalid", preview: PREVIEW_FINDINGS } },
};
export const NoCacheKey: Story = {
  args: {
    ...base,
    initialStep: 1,
    check: {
      kind: "Missing",
      missing: "CacheKey",
      findings: [],
      templates: TEMPLATES,
      pullRequest: null,
    },
  },
};
export const NoCacheKeyWithFindings: Story = {
  args: {
    ...base,
    initialStep: 1,
    check: {
      kind: "Missing",
      missing: "CacheKey",
      findings: PREVIEW_FINDINGS.findings,
      templates: TEMPLATES,
      pullRequest: null,
    },
  },
};

const templatePullRequest = (state: "Open" | "Merged" | "Closed"): Story => ({
  args: {
    ...base,
    initialStep: 1,
    check: {
      kind: "Missing",
      missing: "Devcontainer",
      findings: [],
      templates: [NODE],
      pullRequest: {
        repository: "https://github.com/owner/repo-name",
        branch: "tumpel/devcontainer",
        baseBranch: "main",
        pullRequestNumber: 42,
        url: "https://github.com/owner/repo-name/pull/42",
        state,
      },
    },
  },
});

export const TemplatePullRequestOpen: Story = templatePullRequest("Open");
export const TemplatePullRequestMerged: Story = templatePullRequest("Merged");
export const TemplatePullRequestClosed: Story = templatePullRequest("Closed");
export const ConfigNamesImage: Story = {
  args: {
    ...base,
    initialStep: 1,
    check: {
      kind: "Blocked",
      wording: {
        title: "The devcontainer config cannot build",
        detail:
          ".devcontainer/devcontainer.json on main names the image mcr.microsoft.com/devcontainers/typescript-node.",
        fix: "Remove the image field. Tumpel builds on its own base image. Then check again.",
      },
    },
  },
};
export const SecretSets: Story = {
  args: { ...base, initialStep: 2, initialDraft: { ...base.initialDraft, secretSetIds: ["sst_registry"] } },
};
export const BuildSettings: Story = { args: { ...base, initialStep: 3 } };
export const Review: Story = {
  args: {
    ...base,
    initialStep: 4,
    initialDraft: { ...base.initialDraft, secretSetIds: ["sst_registry", "sst_cloud"] },
  },
};
export const ReviewCheckNotPassed: Story = {
  args: {
    ...base,
    initialStep: 4,
    check: { kind: "Missing", missing: "CacheKey", findings: [], templates: [NODE], pullRequest: null },
  },
};
export const AlreadyOnboarded: Story = {
  args: {
    ...base,
    initialStep: 4,
    refusal: {
      title: "This repository already has a prebuild",
      detail: "owner/repo-name was onboarded on 2026-12-02 and builds from main.",
      fix: "Open its prebuild to change the branch or the build settings.",
    },
  },
};

export const Repository390Px: Story = { ...Repository, globals: MOBILE_390 };
export const CheckFindings390Px: Story = { ...CheckFindings, globals: MOBILE_390 };
export const NoCacheKey390Px: Story = { ...NoCacheKey, globals: MOBILE_390 };
export const TemplatePullRequestOpen390Px: Story = { ...TemplatePullRequestOpen, globals: MOBILE_390 };
export const TemplatePullRequestClosed390Px: Story = { ...TemplatePullRequestClosed, globals: MOBILE_390 };
export const ConfigNamesImage390Px: Story = { ...ConfigNamesImage, globals: MOBILE_390 };
export const SecretSets390Px: Story = { ...SecretSets, globals: MOBILE_390 };
export const BuildSettings390Px: Story = { ...BuildSettings, globals: MOBILE_390 };
export const ReviewCheckNotPassed390Px: Story = { ...ReviewCheckNotPassed, globals: MOBILE_390 };
export const StepListOnAPhone: Story = {
  args: { ...base, initialStep: 1 },
  globals: MOBILE_390,
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Step 2 of 5" }));
  },
};
