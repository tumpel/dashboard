import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import type { MistralSignInStatus } from "../api/port";
import { fakeApi, problem, StoryApp, tenantPath } from "./harness";
import { AWAITING_SIGN_IN, COMPLETED, DENIED, EXCHANGING, mistralFakes } from "./mistral-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/SecretSets/MistralSignIn", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const add = (secretSetId: string) => tenantPath(`/secrets/${secretSetId}/add?secret=Mistral`);

const signIn = async () => {
  await userEvent.click(await within(document.body).findByRole("button", { name: "Sign in to Mistral Vibe" }));
};

const reading = (status: MistralSignInStatus) => fakeApi(mistralFakes(status));

export const NotConnected: Story = { args: { path: add("sst_placeholder03"), api: fakeApi({}) } };

export const Replacing: Story = { args: { path: add("sst_placeholder04"), api: fakeApi({}) } };

export const AwaitingSignIn: Story = {
  args: { path: add("sst_placeholder03"), api: reading(AWAITING_SIGN_IN) },
  play: signIn,
};

export const Exchanging: Story = { args: { path: add("sst_placeholder03"), api: reading(EXCHANGING) }, play: signIn };

export const Completed: Story = { args: { path: add("sst_placeholder03"), api: reading(COMPLETED) }, play: signIn };

export const Failed: Story = { args: { path: add("sst_placeholder03"), api: reading(DENIED) }, play: signIn };

export const Unavailable: Story = {
  args: {
    path: add("sst_placeholder03"),
    api: fakeApi({
      signInToMistral: async () => {
        throw problem(
          502,
          "MistralUnavailable",
          "Mistral did not start a sign-in",
          "Mistral did not answer within 15 seconds.",
          "Try again later.",
        );
      },
    }),
  },
  play: signIn,
};

export const NotConnected390Px: Story = { ...NotConnected, globals: MOBILE };
