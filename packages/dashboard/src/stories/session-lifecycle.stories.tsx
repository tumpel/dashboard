import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemCard } from "../components/problem-block";
import { SessionStateBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { createSignedOutStore, DashboardProvider } from "../context";
import {
  DEFAULT_LIFECYCLE_SECONDS,
  type Inherited,
  type LifecycleDrafts,
  type LifecycleKey,
  type LifecycleSetting,
  LifecycleTimeoutFields,
} from "../screens/lifecycle-timeouts";
import { SessionLifecycleSettings } from "../screens/session-lifecycle-settings";
import { fakeAuth } from "./harness";

const MOBILE_390 = { viewport: { value: "390-844", isRotated: false } };

const Page = ({ children }: { children: ReactNode }) => (
  <div className="min-h-screen bg-background p-4 text-foreground sm:p-6">{children}</div>
);

const SettingsPage = ({
  initial,
  isOwner,
  failSave = false,
}: {
  initial: LifecycleSetting;
  isOwner: boolean;
  failSave?: boolean;
}) => {
  const [setting, setSetting] = useState(initial);
  return (
    <Page>
      <PageHeader title="Settings" />
      <SessionLifecycleSettings
        setting={setting}
        isOwner={isOwner}
        onSave={async (next) => {
          if (failSave) throw new Error("The control plane did not answer");
          setSetting(next);
        }}
      />
    </Page>
  );
};

const meta: Meta<typeof SettingsPage> = { title: "Dashboard/Lifecycle/Settings", component: SettingsPage };
export default meta;

type Story = StoryObj<typeof SettingsPage>;

const MIXED: LifecycleSetting = { idleSeconds: 600, stoppedSeconds: 86_400 };

export const OwnerShowsResolvedValues: Story = { args: { initial: MIXED, isOwner: true } };

export const OwnerWithDefaults: Story = { args: { initial: {}, isOwner: true } };

export const MemberReadOnly: Story = { args: { initial: MIXED, isOwner: false } };

export const OwnerEditing: Story = {
  args: { initial: MIXED, isOwner: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole("button", { name: "Edit" }));
  },
};

export const OwnerFieldError: Story = {
  args: { initial: MIXED, isOwner: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Edit" }));
    await userEvent.type(await canvas.findByLabelText("Suspended to stopped (seconds)"), "ten minutes");
  },
};

export const OwnerSaveFailed: Story = {
  args: { initial: MIXED, isOwner: true, failSave: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Edit" }));
    const field = await canvas.findByLabelText("Idle to suspended (seconds)");
    await userEvent.clear(field);
    await userEvent.type(field, "900");
    await userEvent.tab();
    await expect(await canvas.findByRole("button", { name: "Retry" })).toBeVisible();
  },
};

export const OwnerShowsResolvedValues390Px: Story = { ...OwnerShowsResolvedValues, globals: MOBILE_390 };
export const MemberReadOnly390Px: Story = { ...MemberReadOnly, globals: MOBILE_390 };
export const OwnerEditing390Px: Story = { ...OwnerEditing, globals: MOBILE_390 };
export const OwnerSaveFailed390Px: Story = { ...OwnerSaveFailed, globals: MOBILE_390 };

const inheritedFrom = (tenant: number | undefined): Inherited[LifecycleKey] =>
  tenant === undefined ? { seconds: DEFAULT_LIFECYCLE_SECONDS, from: "default" } : { seconds: tenant, from: "tenant" };

const inheritedOf = (tenant: LifecycleSetting): Inherited => ({
  idleSeconds: inheritedFrom(tenant.idleSeconds),
  suspendedSeconds: inheritedFrom(tenant.suspendedSeconds),
  stoppedSeconds: inheritedFrom(tenant.stoppedSeconds),
});

const PersonaFormFrame = ({ tenant, persona }: { tenant: LifecycleSetting; persona: LifecycleDrafts }) => {
  const [drafts, setDrafts] = useState(persona);
  return (
    <Page>
      <PageHeader title="ticket-worker" crumb="Personas" actions={<Button>Save</Button>} />
      <div className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field id="persona-name" label="Name" error={null} hint={null}>
              <Input id="persona-name" defaultValue="ticket-worker" />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Session lifecycle</CardTitle>
            <p className="text-sm text-muted-foreground">
              How long this persona's sessions wait in each state. An empty field uses the tenant's time.
            </p>
          </CardHeader>
          <CardContent className="grid gap-4">
            <LifecycleTimeoutFields
              drafts={drafts}
              inherited={inheritedOf(tenant)}
              onChange={(key, text) => setDrafts({ ...drafts, [key]: text })}
            />
          </CardContent>
        </Card>
      </div>
    </Page>
  );
};

export const PersonaFormInheritsTenantAndDefault: StoryObj<typeof PersonaFormFrame> = {
  render: (args) => <PersonaFormFrame {...args} />,
  args: {
    tenant: { idleSeconds: 600, stoppedSeconds: 86_400 },
    persona: { idleSeconds: "", suspendedSeconds: "", stoppedSeconds: "" },
  },
};

export const PersonaFormOwnValueAndInherited: StoryObj<typeof PersonaFormFrame> = {
  ...PersonaFormInheritsTenantAndDefault,
  args: {
    tenant: { idleSeconds: 600, stoppedSeconds: 86_400 },
    persona: { idleSeconds: "30", suspendedSeconds: "", stoppedSeconds: "" },
  },
};

export const PersonaFormFieldError: StoryObj<typeof PersonaFormFrame> = {
  ...PersonaFormInheritsTenantAndDefault,
  args: {
    tenant: {},
    persona: { idleSeconds: "", suspendedSeconds: "soon", stoppedSeconds: "" },
  },
};

export const PersonaFormInheritsTenantAndDefault390Px: StoryObj<typeof PersonaFormFrame> = {
  ...PersonaFormInheritsTenantAndDefault,
  globals: MOBILE_390,
};

export const PersonaFormOwnValueAndInherited390Px: StoryObj<typeof PersonaFormFrame> = {
  ...PersonaFormOwnValueAndInherited,
  globals: MOBILE_390,
};

const EvictedTurnFrame = () => (
  <DashboardProvider
    value={{
      ports: {
        apiFor: () => {
          throw new Error("The evicted turn story calls no API");
        },
        apiOrigin: "https://api.example.com",
        auth: fakeAuth(),
        reportIssueUrl: "https://github.com/tumpel/dashboard/issues/new",
        now: () => Date.parse("2026-11-15T14:02:11+01:00"),
      },
      signedOut: createSignedOutStore(),
    }}
  >
    <Page>
      <PageHeader
        title="Turn 3"
        crumb="Sessions / brave otter"
        detail={<SessionStateBadge state="Suspended" />}
      />
      <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Turns" className="grid content-start gap-1 rounded-lg border bg-muted p-2">
          <h2 className="px-2 pt-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Turns</h2>
          <span className="grid rounded-md px-2 py-1.5 text-sm">
            <span>Turn 2</span>
            <span className="text-muted-foreground">Completed, 388 lines</span>
          </span>
          <span className="grid rounded-md bg-accent px-2 py-1.5 text-sm font-semibold">
            <span>Turn 3</span>
            <span className="font-semibold text-destructive">Evicted, 41 lines</span>
          </span>
        </nav>
        <div className="grid min-w-0 content-start gap-4">
          <ProblemCard
            wording={{
              title: "Turn 3 stopped: the host ran short of memory",
              detail:
                "The control plane evicted this session's box on host-a while the turn ran. The host had 212 MiB of memory free.",
              fix: "Nothing to fix. The session is Suspended with a snapshot of this turn. Send the next prompt to resume from it.",
            }}
          />
        </div>
      </div>
    </Page>
  </DashboardProvider>
);

export const EvictedTurn: StoryObj<typeof EvictedTurnFrame> = { render: () => <EvictedTurnFrame /> };

export const EvictedTurn390Px: StoryObj<typeof EvictedTurnFrame> = { ...EvictedTurn, globals: MOBILE_390 };

