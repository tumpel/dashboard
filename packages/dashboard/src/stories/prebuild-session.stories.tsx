import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { SessionStateBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import type { PrebuildConfiguration, SessionPrebuildLayer } from "../screens/prebuild/model";
import { SessionPrebuildNote } from "../screens/prebuild/session-layer";
import { NoPrebuildChoice, PrebuildRefusal } from "../screens/prebuild/session-start";
import { TENANT_ID } from "./harness";
import { ACTIVE, FAILED_KEY, FAILING, MOBILE_390, Page } from "./prebuild-fixtures";

const REFUSAL = {
  title: "This repository's prebuild is failing",
  detail: `The devcontainer config on main names an image. The failed key files are sha256:${FAILED_KEY.inputDigest.slice(0, 12)}.`,
  fix: "Fix the config, or start without prebuild to fix it from a session.",
};

const StartForm = ({
  configuration,
  noPrebuild,
  refused,
  pending,
}: {
  configuration: PrebuildConfiguration | null;
  noPrebuild: boolean;
  refused: boolean;
  pending: boolean;
}) => {
  const [checked, setChecked] = useState(noPrebuild);
  return (
    <Page>
      <PageHeader title="Start a session" />
      <Card className="max-w-2xl">
        <CardContent className="grid gap-4">
          <Field id="start-repository" label="Repository" error={null} hint={null}>
            <Input id="start-repository" defaultValue="owner/web-app" />
          </Field>
          <NoPrebuildChoice
            tenantId={TENANT_ID}
            configuration={configuration}
            checked={checked}
            onChange={setChecked}
          />
          <Field id="start-prompt" label="Prompt" error={null} hint={null}>
            <Textarea id="start-prompt" rows={3} defaultValue="Remove the image field from the devcontainer config." />
          </Field>
          {refused && (
            <PrebuildRefusal
              tenantId={TENANT_ID}
              wording={REFUSAL}
              configuration={configuration}
              pending={pending}
              onStartWithoutPrebuild={() => setChecked(true)}
            />
          )}
          {!refused && (
            <div>
              <Button>{checked ? "Start without prebuild" : "Start session"}</Button>
            </div>
          )}
        </CardContent>
      </Card>
    </Page>
  );
};

const meta: Meta<typeof StartForm> = { title: "Dashboard/Prebuilds/SessionStart", component: StartForm };
export default meta;

type Story = StoryObj<typeof StartForm>;

export const Active: Story = { args: { configuration: ACTIVE, noPrebuild: false, refused: false, pending: false } };
export const ActiveWithoutPrebuild: Story = {
  args: { configuration: ACTIVE, noPrebuild: true, refused: false, pending: false },
};
export const Failing: Story = { args: { configuration: FAILING, noPrebuild: false, refused: false, pending: false } };
export const NotOnboarded: Story = { args: { configuration: null, noPrebuild: false, refused: false, pending: false } };
export const Refused: Story = { args: { configuration: FAILING, noPrebuild: false, refused: true, pending: false } };
export const RetryingWithoutPrebuild: Story = {
  args: { configuration: FAILING, noPrebuild: true, refused: true, pending: true },
};

export const Active390Px: Story = { ...Active, globals: MOBILE_390 };
export const ActiveWithoutPrebuild390Px: Story = { ...ActiveWithoutPrebuild, globals: MOBILE_390 };
export const Failing390Px: Story = { ...Failing, globals: MOBILE_390 };
export const Refused390Px: Story = { ...Refused, globals: MOBILE_390 };

const LAYERS: { name: string; layer: SessionPrebuildLayer | null }[] = [
  { name: "Hit", layer: { layer: "Hit", prebuildId: "pbd_active", layerDigest: "a3".repeat(32) } },
  {
    name: "Miss",
    layer: { layer: "Miss", prebuildId: "pbd_active", layerDigest: "a3".repeat(32), inputDigest: "c9".repeat(32) },
  },
  { name: "Waiting", layer: null },
  {
    name: "None, started without prebuild",
    layer: { layer: "None", reason: "NoPrebuildRequested", detail: "started with noPrebuild" },
  },
  { name: "None, not onboarded", layer: { layer: "None", reason: "NotOnboarded", detail: "no configuration" } },
  { name: "None, failing", layer: { layer: "None", reason: "Failing", detail: "the configuration is Failing" } },
  { name: "None, host outdated", layer: { layer: "None", reason: "HostOutdated", detail: "the host is outdated" } },
];

const SessionHeader = ({ layer }: { layer: SessionPrebuildLayer | null }) => (
  <div className="grid max-w-3xl gap-2">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold wrap-anywhere">Fix the devcontainer config</h2>
      <SessionStateBadge state="Running" />
    </div>
    <SessionPrebuildNote layer={layer} />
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
