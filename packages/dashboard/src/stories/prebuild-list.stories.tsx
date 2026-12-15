import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { ApiFailure, type Prebuild } from "../api/port";
import { BUILDING, DOCS, DONE, OTHER, REPO } from "./connection-fixtures";
import { fakeApi, memberWhoami, never, StoryApp, signedOutFailure, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Prebuilds/PrebuildList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const path = tenantPath("/prebuilds");
const selected = (repository: string) => tenantPath(`/prebuilds?repo=${encodeURIComponent(repository)}`);

export const Default: Story = { args: { path: selected(REPO) } };

export const Default390Px: Story = { args: { path: selected(REPO) }, globals: MOBILE };

const LONG_REPO = `https://github.com/owner/a-repository-name-that-goes-on-and-on-and-never-breaks-anywhere-in-the-cell`;

export const LongNames390Px: Story = {
  args: {
    path: selected(LONG_REPO),
    api: fakeApi({
      listLatestPrebuilds: async () => [{ ...DONE, repository: LONG_REPO }],
      listPrebuilds: async (repository) => (repository === LONG_REPO ? [{ ...DONE, repository: LONG_REPO }] : []),
    }),
  },
  globals: MOBILE,
};

export const FailedSelected390Px: Story = {
  args: { path: selected(OTHER) },
  globals: MOBILE,
};

export const BuildingSelected: Story = {
  args: { path: selected(DOCS) },
  play: async () => {
    await within(document.body).findByText(/re-reads when the control plane reports a change, and on Refresh/);
  },
};

const UNRECOGNISED_BUILDING: Prebuild = { ...BUILDING, status: { state: "Unrecognised" } };

export const UnrecognisedState: Story = {
  args: {
    path: selected(DOCS),
    api: fakeApi({
      listLatestPrebuilds: async () => [UNRECOGNISED_BUILDING],
      listPrebuilds: async (repository) => (repository === DOCS ? [UNRECOGNISED_BUILDING] : []),
    }),
  },
  play: async () => {
    const page = within(document.body);
    const panel = await page.findByLabelText(/Prebuild of/);
    const sentence = await within(panel).findByRole("status");
    expect(sentence.textContent).toMatch(/^Unknown since/);
    expect(page.queryByText(/Unrecognised/)).toBeNull();
  },
};

export const Loading: Story = {
  args: { path, api: fakeApi({ listLatestPrebuilds: never }) },
};

export const NoPrebuildYet: Story = { args: { path, api: fakeApi({ listLatestPrebuilds: async () => [] }) } };

export const NoPrebuildYet390Px: Story = {
  args: {
    path: selected(REPO),
    api: fakeApi({ listLatestPrebuilds: async () => [] }),
  },
  globals: MOBILE,
  play: async () => {
    const page = within(document.body);
    expect(await page.findAllByText("No prebuild yet")).toHaveLength(1);
    expect(page.queryByLabelText(/Prebuild of/)).toBeNull();
  },
};

export const RepositoryNoPrebuild: Story = {
  args: { path: selected("https://github.com/owner/new-repo") },
};

export const MemberView: Story = {
  args: { path: selected(REPO), api: fakeApi({ whoami: memberWhoami }) },
};

const ListError: Story = {
  args: {
    path: selected(REPO),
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
