import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import type { TumpelApi } from "../api/port";
import { PageHeader } from "../components/page-header";
import { StateLabel } from "../components/state-label";
import type { SessionPrebuildLayer } from "../screens/prebuild/model";
import { SessionPrebuildNote } from "../screens/prebuild/session-layer";
import { fakeApi, never, problem, StoryApp, TENANT_ID, tenantPath } from "./harness";
import { ACTIVE, FAILED_KEY, FAILING, MOBILE_390, Page } from "./prebuild-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Prebuilds/SessionStart", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const START_PATH = tenantPath(
  "/sessions/new?source=prompt&persona=prs_placeholder01&repo=owner/web-app&model=model-name&prompt=Remove%20the%20image%20field%20from%20the%20devcontainer%20config.",
);

const refusePrebuild: TumpelApi["startSession"] = async () => {
  throw problem(
    409,
    "PrebuildFailing",
    "This repository's prebuild is failing",
    `The devcontainer config on main names an image. The failed key files are sha256:${FAILED_KEY.inputDigest.slice(0, 12)}.`,
    "Fix the config, or start without prebuild to fix it from a session.",
  );
};

const press = async (canvasElement: HTMLElement, name: string) =>
  userEvent.click(await within(canvasElement).findByRole("button", { name }));

export const Active: Story = {
  args: { path: START_PATH, api: fakeApi({ listPrebuildConfigurations: async () => [ACTIVE] }) },
};
export const ActiveWithoutPrebuild: Story = {
  args: Active.args,
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("checkbox", { name: /Start without prebuild/ }));
  },
};
export const Failing: Story = {
  args: { path: START_PATH, api: fakeApi({ listPrebuildConfigurations: async () => [FAILING] }) },
};
export const NotOnboarded: Story = { args: { path: START_PATH } };
export const PrebuildUnread: Story = {
  args: {
    path: START_PATH,
    api: fakeApi({
      listPrebuildConfigurations: async () => {
        throw problem(
          403,
          "Forbidden",
          "Not allowed",
          "Your sign-in cannot read this tenant's prebuilds.",
          "Ask an Owner for access, then retry.",
        );
      },
    }),
  },
};
export const Refused: Story = {
  args: {
    path: START_PATH,
    api: fakeApi({ listPrebuildConfigurations: async () => [FAILING], startSession: refusePrebuild }),
  },
  play: ({ canvasElement }) => press(canvasElement, "Start session"),
};
export const RetryingWithoutPrebuild: Story = {
  args: {
    path: START_PATH,
    api: fakeApi({
      listPrebuildConfigurations: async () => [FAILING],
      startSession: (body) => (body.noPrebuild ? never() : refusePrebuild(body)),
    }),
  },
  play: async ({ canvasElement }) => {
    await press(canvasElement, "Start session");
    await press(canvasElement, "Start without prebuild");
  },
};

export const Active390Px: Story = { ...Active, globals: MOBILE_390 };
export const ActiveWithoutPrebuild390Px: Story = { ...ActiveWithoutPrebuild, globals: MOBILE_390 };
export const Failing390Px: Story = { ...Failing, globals: MOBILE_390 };
export const Refused390Px: Story = { ...Refused, globals: MOBILE_390 };

const LAYERS: { name: string; layer: SessionPrebuildLayer }[] = [
  { name: "Hit", layer: { layer: "Hit", prebuildId: "pbd_active", layerDigest: "a3".repeat(32) } },
  {
    name: "Miss",
    layer: { layer: "Miss", prebuildId: "pbd_active", layerDigest: "a3".repeat(32), inputDigest: "c9".repeat(32) },
  },
  {
    name: "None, started without prebuild",
    layer: { layer: "None", reason: "NoPrebuildRequested", detail: "started with noPrebuild" },
  },
  { name: "None, not onboarded", layer: { layer: "None", reason: "NotOnboarded", detail: "no configuration" } },
  { name: "None, failing", layer: { layer: "None", reason: "Failing", detail: "the configuration is Failing" } },
  { name: "None, host outdated", layer: { layer: "None", reason: "HostOutdated", detail: "the host is outdated" } },
];

const SessionHeader = ({ layer }: { layer: SessionPrebuildLayer }) => (
  <div className="grid max-w-3xl gap-2">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold wrap-anywhere">Fix the devcontainer config</h2>
      <StateLabel state="Running" />
    </div>
    <SessionPrebuildNote tenantId={TENANT_ID} repository={ACTIVE.repository} layer={layer} />
  </div>
);

const EveryLayer = () => (
  <Page>
    <PageHeader title="How a session started" />
    <div className="grid gap-8">
      {LAYERS.map(({ name, layer }) => (
        <section key={name} className="grid gap-2">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{name}</h3>
          <SessionHeader layer={layer} />
        </section>
      ))}
    </div>
  </Page>
);

export const SessionHitMissNone: StoryObj<typeof EveryLayer> = { render: () => <EveryLayer /> };
export const SessionHitMissNone390Px: StoryObj<typeof EveryLayer> = { ...SessionHitMissNone, globals: MOBILE_390 };
