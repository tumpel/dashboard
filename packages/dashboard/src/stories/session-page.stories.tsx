import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { createHttpApi } from "../api/http";
import type { TumpelApi } from "../api/port";
import { fakeApi, never, problem, SESSIONS, StoryApp, TENANT_ID, tenantPath } from "./harness";
import { CATALOG_WITHOUT_SPEND } from "./metric-fixtures";
import { type PlacedSession, QUEUED_FAILED, turnFakes, turnsFor } from "./session-fixtures";
import { designApi } from "./session-page-fakes";
import { DESIGN_SESSIONS } from "./session-page-fixtures";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const SessionPageStory = ({ open = "", api }: { open?: string; api?: Partial<TumpelApi> }) => (
  <StoryApp path={tenantPath(`/sessions${open}`)} api={designApi(DESIGN_SESSIONS, api)} />
);

const meta: Meta<typeof SessionPageStory> = { title: "Dashboard/Sessions/SessionPage", component: SessionPageStory };
export default meta;

type Story = StoryObj<typeof SessionPageStory>;

const sessionOf = (sessionId: string): PlacedSession => {
  const found = SESSIONS.find((session) => session.sessionId === sessionId);
  if (found === undefined) throw new Error(`No story session ${sessionId}; add it to SESSIONS in harness.tsx`);
  return found;
};

export const Running: Story = { args: { open: "/ses_running" } };
export const Running390Px: Story = { ...Running, globals: MOBILE };

export const Idle: Story = { args: { open: "/ses_idle" } };
export const Idle390Px: Story = { ...Idle, globals: MOBILE };

export const TurnFailed: Story = { args: { open: "/ses_failed" } };
export const TurnFailed390Px: Story = { ...TurnFailed, globals: MOBILE };

export const ArchivedTurnFailed: Story = { args: { open: "/ses_failed_archived" } };
export const ArchivedTurnFailed390Px: Story = { ...ArchivedTurnFailed, globals: MOBILE };

export const Queued: Story = { args: { open: "/ses_queued" } };
export const Queued390Px: Story = { ...Queued, globals: MOBILE };

export const PromptWaiting: Story = { args: { open: "/ses_waiting" } };
export const PromptWaiting390Px: Story = { ...PromptWaiting, globals: MOBILE };

export const PromptWaitingPanel: Story = { args: { open: "/ses_waiting/turns/trn_ses_waiting_1?panel=details" } };
export const PromptWaitingPanel390Px: Story = { ...PromptWaitingPanel, globals: MOBILE };

export const PromptWaitingOverHttp: Story = {
  tags: ["!dev"],
  render: () => {
    const { getSessionView, cancelTurn, stopSession } = createHttpApi(
      "https://api.example.com",
      TENANT_ID,
      async () => ({ kind: "Token", token: "story" }),
      () => undefined,
    );
    return (
      <StoryApp
        path={tenantPath("/sessions/ses_waiting/turns/trn_ses_waiting_1?panel=details")}
        api={{ ...designApi(DESIGN_SESSIONS), getSessionView, cancelTurn, stopSession }}
      />
    );
  },
};

export const Archived: Story = { args: { open: "/ses_archived" } };
export const Archived390Px: Story = { ...Archived, globals: MOBILE };

export const FromAnIssue: Story = { args: { open: "/ses_issue" } };
export const FromAnIssue390Px: Story = { ...FromAnIssue, globals: MOBILE };

export const RawTranscript: Story = { args: { open: "/ses_idle?compact=0" } };
export const RawTranscript390Px: Story = { ...RawTranscript, globals: MOBILE };

export const LongSession: Story = { args: { open: "/ses_long" } };
export const LongSession390Px: Story = { ...LongSession, globals: MOBILE };

export const OpenedAtATurn: Story = { args: { open: "/ses_long/turns/trn_ses_long_2" } };
export const OpenedAtATurn390Px: Story = { ...OpenedAtATurn, globals: MOBILE };

const manyMessages: TumpelApi["readTranscript"] = async (...query) => {
  const page = await designApi(DESIGN_SESSIONS).readTranscript(...query);
  if (page.form !== "Compact") return page;
  const turns = page.turns.map((turn) => ({
    ...turn,
    lines: Array.from({ length: 8 }, (_, copy) =>
      turn.lines.map((line) => ({ ...line, lineSeq: line.lineSeq + copy * 100 })),
    ).flat(),
  }));
  return { ...page, turns };
};

export const OpenedAtAListedTurn: Story = {
  args: { open: "/ses_long/turns/trn_ses_long_6", api: { readTranscript: manyMessages } },
};

export const TurnOfAnotherSession: Story = { args: { open: "/ses_long/turns/trn_ses_idle_1" } };

export const Loading: Story = { args: { open: "/ses_idle", api: { getSession: never } } };
export const Loading390Px: Story = { ...Loading, globals: MOBILE };

export const DetailsPanel: Story = { args: { open: "/ses_foreman?panel=details" } };
export const DetailsPanel390Px: Story = { ...DetailsPanel, globals: MOBILE };

const scrollToCost: Story["play"] = async () => {
  (await within(document.body).findByRole("heading", { name: "Cost" })).scrollIntoView();
};

export const DetailsPanelCostAndSnapshots: Story = { ...DetailsPanel, play: scrollToCost };
export const DetailsPanelCostAndSnapshots390Px: Story = { ...DetailsPanelCostAndSnapshots, globals: MOBILE };

export const DetailsPanelNothingReported: Story = {
  args: {
    open: "/ses_queued?panel=details",
    api: { metricCatalog: async () => ({ ...CATALOG_WITHOUT_SPEND, metrics: [] }) },
  },
};

export const List: Story = {};
export const List390Px: Story = { globals: MOBILE };

export const NoSessionsYet: Story = {
  args: { api: { listSessions: async () => ({ items: [], nextCursor: null }) } },
};
export const NoSessionsYet390Px: Story = { ...NoSessionsYet, globals: MOBILE };

export const NoMatch: Story = { args: { open: "?q=invoice+export" } };
export const NoMatch390Px: Story = { ...NoMatch, globals: MOBILE };

const refuse = (code: "CredentialExpired" | "SteerUnsupported", title: string, detail: string, fix: string) => () =>
  Promise.reject(problem(409, code, title, detail, fix));

export const SendRefused: Story = {
  args: {
    open: "/ses_idle",
    api: {
      sendTurn: refuse(
        "CredentialExpired",
        "Credential expired",
        "Secret set A holds an Anthropic subscription token that expired 2026-11-14.",
        "Replace the token in Secret set A, then send again.",
      ),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.type(await canvas.findByRole("textbox", { name: "Send the next prompt" }), "Also check the footer");
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));
  },
};
export const SendRefused390Px: Story = { ...SendRefused, globals: MOBILE };

export const SteerRefused: Story = {
  args: {
    open: "/ses_running",
    api: {
      steerTurn: refuse(
        "SteerUnsupported",
        "This turn cannot be steered",
        "The turn ended before the steer arrived.",
        "Send it as the next prompt.",
      ),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.type(await canvas.findByRole("textbox", { name: "Steer the running turn" }), "Sort them by date");
    await userEvent.click(canvas.getByRole("button", { name: "Steer" }));
  },
};
export const SteerRefused390Px: Story = { ...SteerRefused, globals: MOBILE };

export const ReadError: Story = {
  args: {
    open: "/ses_idle",
    api: {
      readTranscript: () =>
        Promise.reject(
          problem(
            400,
            "InvalidRequest",
            "The transcript read failed",
            "The service refused the read.",
            "Retry. Nothing is lost.",
          ),
        ),
    },
  },
};
export const ReadError390Px: Story = { ...ReadError, globals: MOBILE };

const FleetStory = ({ open, api }: { open: string; api: Partial<TumpelApi> }) => (
  <StoryApp path={tenantPath(`/sessions/${open}`)} api={fakeApi(api)} />
);

export const WithoutParts: StoryObj<typeof FleetStory> = { render: () => <FleetStory open="ses_1" api={{}} /> };

export const LongName390Px: StoryObj<typeof FleetStory> = {
  render: () => <FleetStory open="5c1e7a90-3b2d-4f6e-9a81-0d4c7b2e6f13" api={{}} />,
  globals: MOBILE,
};

export const QueuedStartFailed: StoryObj<typeof FleetStory> = {
  render: () => (
    <FleetStory
      open={QUEUED_FAILED.sessionId}
      api={{
        getSession: async () => QUEUED_FAILED,
        readTranscript: async () => ({
          form: "Compact",
          sessionId: QUEUED_FAILED.sessionId,
          sessionState: QUEUED_FAILED.state,
          turns: [],
          cursor: 0,
          finished: true,
        }),
        ...turnFakes([QUEUED_FAILED.lastTurn]),
      }}
    />
  ),
};
export const QueuedStartFailed390Px: StoryObj<typeof FleetStory> = { ...QueuedStartFailed, globals: MOBILE };

export const UnrecognisedState: StoryObj<typeof FleetStory> = {
  render: () => (
    <FleetStory open="ses_6" api={{ getSession: async () => ({ ...sessionOf("ses_6"), state: "Unrecognised" }) }} />
  ),
};

const evictedTurns = turnsFor(sessionOf("ses_4"), "Failed").map((turn) =>
  turn.state === "Failed"
    ? {
        ...turn,
        reason: "Evicted" as const,
        detail:
          "The control plane evicted this session's box on host-a while the turn ran. The host had 212 MiB of memory free.",
      }
    : turn,
);

export const EvictedTurn: StoryObj<typeof FleetStory> = {
  render: () => (
    <FleetStory
      open="ses_4"
      api={{
        getSession: async () => ({
          ...sessionOf("ses_4"),
          state: "Suspended",
          lastTurnState: "Failed",
          lastTurn: evictedTurns[2] ?? sessionOf("ses_4").lastTurn,
        }),
        ...turnFakes(evictedTurns),
      }}
    />
  ),
};
export const EvictedTurn390Px: StoryObj<typeof FleetStory> = { ...EvictedTurn, globals: MOBILE };

export const SelectSessions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("wise owl");
    await userEvent.click(canvas.getByRole("button", { name: "Select sessions to archive" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select quiet heron" }));
  },
};
export const SelectSessions390Px: Story = { ...SelectSessions, globals: MOBILE };

export const Filters: Story = {
  args: { open: "?state=Stopped&personaId=prs_builder&tag=crew:webhooks" },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "More filters" }));
  },
};
export const Filters390Px: Story = { ...Filters, globals: MOBILE };
