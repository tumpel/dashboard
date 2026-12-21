import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import type { SessionLifecycleRead } from "../api/port";
import { PageHeader } from "../components/page-header";
import { DEFAULT_LIFECYCLE_SECONDS, type LifecycleSetting } from "../screens/lifecycle-timeouts";
import { SessionLifecycleSettings } from "../screens/session-lifecycle-settings";
import { fakeApi, SESSIONS, StoryApp, tenantPath } from "./harness";
import { turnId, turnsFor } from "./session-fixtures";

const MOBILE_390 = { viewport: { value: "390-844", isRotated: false } };

const Page = ({ children }: { children: ReactNode }) => (
  <div className="min-h-screen bg-background p-4 text-foreground sm:p-6">{children}</div>
);

const readOf = (timeouts: LifecycleSetting): SessionLifecycleRead => ({
  timeouts,
  resolved: {
    idleSeconds: timeouts.idleSeconds ?? DEFAULT_LIFECYCLE_SECONDS,
    suspendedSeconds: timeouts.suspendedSeconds ?? DEFAULT_LIFECYCLE_SECONDS,
    stoppedSeconds: timeouts.stoppedSeconds ?? DEFAULT_LIFECYCLE_SECONDS,
  },
});

const SettingsPage = ({
  initial,
  isOwner,
  failSave = false,
}: {
  initial: LifecycleSetting;
  isOwner: boolean;
  failSave?: boolean;
}) => {
  const [timeouts, setTimeouts] = useState(initial);
  return (
    <Page>
      <PageHeader title="Settings" />
      <SessionLifecycleSettings
        read={readOf(timeouts)}
        isOwner={isOwner}
        onSave={async (key, seconds) => {
          if (failSave) throw new Error("The control plane did not answer");
          const { [key]: _replaced, ...rest } = timeouts;
          setTimeouts(seconds === undefined ? rest : { ...rest, [key]: seconds });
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

const TENANT_TIMEOUTS: LifecycleSetting = { idleSeconds: 600, stoppedSeconds: 86_400 };

const PERSONA_PATH = tenantPath("/personas/prs_placeholder01");

const personaApi = (own: LifecycleSetting) => {
  const base = fakeApi();
  return fakeApi({
    getSessionLifecycle: async () => readOf(TENANT_TIMEOUTS),
    getPersona: async (personaId) => ({ ...(await base.getPersona(personaId)), sessionLifecycle: own }),
  });
};

const PersonaStory = ({ own }: { own: LifecycleSetting }) => <StoryApp path={PERSONA_PATH} api={personaApi(own)} />;

export const PersonaFormInheritsTenantAndDefault: StoryObj<typeof PersonaStory> = {
  render: () => <PersonaStory own={{}} />,
};

export const PersonaFormOwnValueAndInherited: StoryObj<typeof PersonaStory> = {
  render: () => <PersonaStory own={{ idleSeconds: 30 }} />,
};

export const PersonaFormFieldError: StoryObj<typeof PersonaStory> = {
  render: () => <PersonaStory own={{}} />,
  play: async ({ canvasElement }) => {
    await userEvent.type(
      await within(canvasElement).findByLabelText("Suspended to stopped (seconds)", undefined, { timeout: 5000 }),
      "soon",
    );
  },
};

export const PersonaFormInheritsTenantAndDefault390Px: StoryObj<typeof PersonaStory> = {
  ...PersonaFormInheritsTenantAndDefault,
  globals: MOBILE_390,
};

export const PersonaFormOwnValueAndInherited390Px: StoryObj<typeof PersonaStory> = {
  ...PersonaFormOwnValueAndInherited,
  globals: MOBILE_390,
};

const EVICTED_PATH = tenantPath(`/sessions/ses_4/turns/${turnId("ses_4", 3)}`);

const evictedApi = () => {
  const placed = SESSIONS.find((session) => session.sessionId === "ses_4");
  if (placed === undefined) throw new Error("No story session ses_4; add it to SESSIONS in harness.tsx");
  return fakeApi({
    getSession: async () => ({ ...placed, state: "Suspended" }),
    listTurns: async () =>
      turnsFor(placed, "Failed").map((turn) =>
        turn.state === "Failed"
          ? {
              ...turn,
              reason: "Evicted" as const,
              detail:
                "The control plane evicted this session's box on host-a while the turn ran. The host had 212 MiB of memory free.",
            }
          : turn,
      ),
  });
};

const EvictedTurnStory = () => <StoryApp path={EVICTED_PATH} api={evictedApi()} />;

export const EvictedTurn: StoryObj<typeof EvictedTurnStory> = { render: () => <EvictedTurnStory /> };

export const EvictedTurn390Px: StoryObj<typeof EvictedTurnStory> = { ...EvictedTurn, globals: MOBILE_390 };
