import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  fakeApi,
  followRawFrames,
  never,
  problem,
  SESSIONS,
  StoryApp,
  signedOutFailure,
  tenantPath,
  throughRealClient,
} from "./harness";
import { CATALOG_WITHOUT_SPEND } from "./metric-fixtures";
import { type PlacedSession, QUEUED, QUEUED_FAILED, transcriptPage, turnId, turnsFor } from "./session-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Sessions/SessionDetail", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const NOW = Date.parse("2026-11-15T14:02:11+01:00");

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const sessionOf = (sessionId: string): PlacedSession => {
  const found = SESSIONS.find((session) => session.sessionId === sessionId);
  if (found === undefined) throw new Error(`No story session ${sessionId}; add it to SESSIONS in harness.tsx`);
  return found;
};

const turnPath = (sessionId: string, rest = "") =>
  tenantPath(`/sessions/${sessionId}/turns/${turnId(sessionId, 3)}${rest}`);

export const Live: Story = { args: { path: turnPath("ses_1") } };

export const Live390Px: Story = { args: Live.args, globals: MOBILE };

export const Loading: Story = {
  args: { path: turnPath("ses_1"), api: fakeApi({ getSession: never, listTurns: never }) },
};

export const Loading390Px: Story = { args: Loading.args, globals: MOBILE };

export const Idle: Story = { args: { path: turnPath("ses_4") } };

export const Unnamed: Story = { args: { path: turnPath("b7b0a2d1-e289-4871-bf74-580468420203") } };

export const LongName: Story = { args: { path: turnPath("5c1e7a90-3b2d-4f6e-9a81-0d4c7b2e6f13") } };

export const LongName390Px: Story = { args: LongName.args, globals: MOBILE };

export const WithoutPrebuild: Story = {
  args: {
    path: turnPath("ses_4"),
    api: fakeApi({
      getSession: async () => ({
        ...sessionOf("ses_4"),
        lastTurnImage: { kind: "Full", guestImageDigest: "7e".repeat(32) },
        prebuildLayer: {
          layer: "None",
          reason: "NoPrebuild",
          detail:
            "https://github.com/owner/repo-name has no stored prebuild; start a prebuild of it so later sessions start from its layer",
        },
      }),
    }),
  },
};

export const SendRefused: Story = {
  args: {
    path: turnPath("ses_4"),
    api: fakeApi({
      sendTurn: () =>
        Promise.reject(
          problem(
            409,
            "CredentialExpired",
            "Credential expired",
            "Secret set A holds an Anthropic subscription token that expired 2026-11-14.",
            "Replace the token in Secret set A, then send again.",
          ),
        ),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole("textbox", { name: "Next prompt" }), "Address the review comments");
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));
  },
};

export const TurnFailed: Story = {
  args: {
    path: turnPath("ses_4"),
    api: fakeApi({ listTurns: async () => turnsFor(sessionOf("ses_4"), "Failed") }),
  },
};

export const ReadError: Story = {
  args: {
    path: turnPath("ses_1"),
    api: fakeApi({
      readTranscript: async (sessionId, query) => {
        if (query.after === undefined) return transcriptPage(sessionOf(sessionId), query, false, NOW);
        throw problem(
          400,
          "InvalidRequest",
          "The transcript read failed",
          `Transcripts_read refused the read after line ${query.after}.`,
          "Resume reads on from the last line shown. Nothing is lost.",
        );
      },
    }),
  },
};

export const SignedOut: Story = {
  args: {
    path: turnPath("ses_1"),
    api: fakeApi({
      readTranscript: async (sessionId, query) => {
        if (query.after === undefined) return transcriptPage(sessionOf(sessionId), query, false, NOW);
        throw signedOutFailure;
      },
    }),
  },
};

export const Suspended: Story = {
  args: {
    path: turnPath("ses_6"),
    api: fakeApi({ getSession: async () => ({ ...sessionOf("ses_6"), state: "Suspended" }) }),
  },
};

export const Archived: Story = {
  args: {
    path: turnPath("ses_6"),
    api: fakeApi({ getSession: async () => ({ ...sessionOf("ses_6"), state: "Archived" }) }),
  },
};

export const UnrecognisedState: Story = {
  args: {
    path: turnPath("ses_6"),
    api: fakeApi({ getSession: async () => ({ ...sessionOf("ses_6"), state: "Unrecognised" }) }),
  },
};

export const SnapshotsTab: Story = { args: { path: turnPath("ses_4", "?tab=snapshots") } };

export const SnapshotsTab390Px: Story = { args: SnapshotsTab.args, globals: MOBILE };

export const HandoversTab: Story = { args: { path: turnPath("ses_4", "?tab=handovers") } };

export const HandoversTab390Px: Story = { args: HandoversTab.args, globals: MOBILE };

export const StopFailuresTab: Story = {
  args: {
    path: turnPath("ses_4", "?tab=stop-failures"),
    api: fakeApi({
      listStopFailures: async (sessionId) => [
        {
          stopFailureId: "stf_1",
          tenantId: sessionOf(sessionId).tenantId,
          sessionId,
          reason: "NotAnswered",
          detail: "The host did not answer the stop within its budget. Stop again once the host is Online.",
          failedAt: "2026-11-15T12:10:00+01:00",
          createdAt: NOW,
        },
      ],
    }),
  },
};

export const CostTab: Story = { args: { path: turnPath("ses_4", "?tab=cost") } };

export const CostTab390Px: Story = { args: CostTab.args, globals: MOBILE };

export const CostNotReported: Story = {
  args: {
    path: turnPath("ses_4", "?tab=cost"),
    api: fakeApi({ metricCatalog: async () => CATALOG_WITHOUT_SPEND }),
  },
};

export const StartupTab: Story = { args: { path: turnPath("ses_4", "?tab=startup") } };

export const StartupTab390Px: Story = { args: StartupTab.args, globals: MOBILE };

export const StartupNotReported: Story = {
  args: {
    path: turnPath("ses_4", "?tab=startup"),
    api: fakeApi({
      metricCatalog: async () => ({
        metrics: CATALOG_WITHOUT_SPEND.metrics.filter((item) => item.metric !== "turn.phase"),
      }),
    }),
  },
};

export const Queued: Story = {
  args: {
    path: tenantPath(`/sessions/${QUEUED.sessionId}/turns/${QUEUED.lastTurnId}`),
    api: fakeApi({
      getSession: async () => QUEUED,
      listTurns: async () => [QUEUED.lastTurn],
      stopSession: async () => QUEUED,
      archiveSession: async () => QUEUED,
    }),
  },
};

export const QueuedFailed: Story = {
  args: {
    path: tenantPath(`/sessions/${QUEUED_FAILED.sessionId}/turns/${QUEUED_FAILED.lastTurnId}`),
    api: fakeApi({ getSession: async () => QUEUED_FAILED, listTurns: async () => [QUEUED_FAILED.lastTurn] }),
  },
};

export const Queued390Px: Story = { args: Queued.args, globals: MOBILE };

export const StopFailuresTab390Px: Story = { args: StopFailuresTab.args, globals: MOBILE };

const idleWithNext = (step: string) => ({
  ...sessionOf("ses_6"),
  state: "Idle",
  next: { step, dueAt: "2026-11-15T14:07:11+01:00" },
});

export const NextStepScheduled: Story = {
  args: {
    path: turnPath("ses_6"),
    api: fakeApi({
      getSession: () => throughRealClient(idleWithNext("Suspend"), (api) => api.getSession("ses_6")),
      listEvents: async (query) => ({
        events:
          (query.afterEventId ?? 0) < 900
            ? [
                {
                  event: "SessionStepScheduled",
                  eventId: 900,
                  tenantId: sessionOf("ses_6").tenantId,
                  createdAt: NOW,
                  sessionId: "ses_6",
                  step: "Suspend",
                  dueAt: "2026-11-15T14:07:11+01:00",
                },
              ]
            : [],
        lastEventId: 900,
      }),
    }),
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    expect(await page.findByText(/This session suspends at/)).toBeVisible();
    expect(await page.findByText(/Notice: this session suspends at/)).toBeVisible();
  },
};

export const NextStepScheduled390Px: Story = { args: NextStepScheduled.args, globals: MOBILE };

export const ArchivedCanResume: Story = {
  args: {
    path: turnPath("ses_6"),
    api: fakeApi({ getSession: async () => ({ ...sessionOf("ses_6"), state: "Archived" }) }),
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    expect(await page.findByText(/starts a fresh box with the transcript/)).toBeVisible();
    expect(await page.findByPlaceholderText("Next prompt")).toBeEnabled();
  },
};

export const UnknownNextStep: Story = {
  args: {
    path: turnPath("ses_6"),
    api: fakeApi({ getSession: () => throughRealClient(idleWithNext("Hibernate"), (api) => api.getSession("ses_6")) }),
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    expect(await page.findByText(/This dashboard does not know the step/)).toBeVisible();
    expect(await within(document.body).findByText(/Hibernate/)).toBeVisible();
    expect(await page.findByPlaceholderText("Next prompt")).toBeEnabled();
  },
};

const liveFrame = (fields: Record<string, unknown>) => ({
  eventId: 900,
  tenantId: sessionOf("ses_6").tenantId,
  createdAt: NOW,
  sessionId: "ses_6",
  ...fields,
});

export const UnknownLiveEvent: Story = {
  args: {
    path: turnPath("ses_6"),
    api: fakeApi({
      followEvents: followRawFrames([
        liveFrame({ event: "SessionStepScheduled", step: "Hibernate", dueAt: "2026-11-15T14:09:11+01:00" }),
        liveFrame({ eventId: 901, event: "SessionHibernated" }),
      ]),
    }),
  },
  play: async ({ canvasElement }) => {
    expect(await within(document.body).findAllByText(/"Hibernate"/)).not.toHaveLength(0);
    expect(await within(document.body).findAllByText(/SessionHibernated/)).not.toHaveLength(0);
    expect(await within(canvasElement).findByPlaceholderText("Next prompt")).toBeEnabled();
  },
};
