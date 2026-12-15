import type { Meta, StoryObj } from "@storybook/react-vite";
import { ApiFailure } from "../api/port";
import { DONE, OTHER, REPO } from "./connection-fixtures";
import { fakeApi, memberWhoami, never, StoryApp, signedOutFailure, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Prebuilds/PrebuildList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const path = tenantPath("/prebuilds");

export const Default: Story = { args: { path: tenantPath(`/prebuilds?repo=${encodeURIComponent(REPO)}`) } };

export const Default390Px: Story = {
  args: { path: tenantPath(`/prebuilds?repo=${encodeURIComponent(REPO)}`) },
  globals: MOBILE,
};

const LONG_REPO = `https://github.com/owner/a-repository-name-that-goes-on-and-on-and-never-breaks-anywhere-in-the-cell`;

export const LongNames390Px: Story = {
  args: {
    path: tenantPath(`/prebuilds?repo=${encodeURIComponent(LONG_REPO)}`),
    api: fakeApi({
      listLatestPrebuilds: async () => [{ ...DONE, repository: LONG_REPO }],
      listPrebuilds: async (repository) => (repository === LONG_REPO ? [{ ...DONE, repository: LONG_REPO }] : []),
    }),
  },
  globals: MOBILE,
};

export const FailedSelected390Px: Story = {
  args: { path: tenantPath(`/prebuilds?repo=${encodeURIComponent(OTHER)}`) },
  globals: MOBILE,
};

export const Loading: Story = {
  args: { path, api: fakeApi({ listLatestPrebuilds: never }) },
};

export const NoPrebuildYet: Story = { args: { path, api: fakeApi({ listLatestPrebuilds: async () => [] }) } };

export const NoPrebuildYet390Px: Story = {
  args: { path, api: fakeApi({ listLatestPrebuilds: async () => [] }) },
  globals: MOBILE,
};

export const RepositoryNoPrebuild: Story = {
  args: { path: tenantPath(`/prebuilds?repo=${encodeURIComponent("https://github.com/owner/new-repo")}`) },
};

export const MemberView: Story = {
  args: { path: tenantPath(`/prebuilds?repo=${encodeURIComponent(REPO)}`), api: fakeApi({ whoami: memberWhoami }) },
};

const ListError: Story = {
  args: {
    path: tenantPath(`/prebuilds?repo=${encodeURIComponent(REPO)}`),
    api: fakeApi({
      listLatestPrebuilds: () =>
        Promise.reject(
          new ApiFailure({
            kind: "Unexpected",
            status: 500,
            detail: "Prebuilds_listLatest answered 500 and did not say why.",
          }),
        ),
    }),
  },
};

export { ListError as Error };

export const SignedOut: Story = {
  args: { path, api: fakeApi({ listLatestPrebuilds: () => Promise.reject(signedOutFailure) }) },
};
