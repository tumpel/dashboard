import {
  ApiFailure,
  type GitHubIssue,
  type GitHubRepository,
  type Persona,
  type Session,
  type SessionStatus,
  type TranscriptPage,
  type TranscriptQuery,
  type TumpelApi,
  type Turn,
} from "../api/port";
import { sessionLabel } from "../fleet";
import { personaSummary } from "./summaries";

export type PlacedSession = Session & { hostId: string; boxId: string };

type SessionApi = Pick<
  TumpelApi,
  | "getSession"
  | "patchSession"
  | "setSessionTitle"
  | "startSession"
  | "startSessionFromIssue"
  | "stopSession"
  | "archiveSession"
  | "archiveSessions"
  | "listTurns"
  | "listSteers"
  | "getTurn"
  | "sendTurn"
  | "steerTurn"
  | "cancelTurn"
  | "readTranscript"
  | "listSnapshots"
  | "listCredentialHandovers"
  | "listStopFailures"
  | "listPersonas"
  | "getGitHubConnection"
  | "listGitHubInstallations"
  | "listRepositories"
  | "listIssues"
>;

export const turnId = (sessionId: string, index: number): string => `trn_${sessionId}_${index}`;

const repository = (owner: string, name: string, defaultBranch: string, isPrivate: boolean): GitHubRepository => ({
  owner,
  name,
  defaultBranch,
  private: isPrivate,
  htmlUrl: `https://github.com/${owner}/${name}`,
});

export const REPOSITORIES: GitHubRepository[] = [
  repository("owner", "repo-name", "main", true),
  repository("owner", "other-repo", "main", false),
  repository("owner", "docs-site", "gh-pages", false),
];

const issue = (name: string, issueNumber: number, title: string, labels: string[], updatedAt: string): GitHubIssue => ({
  issueNumber,
  title,
  htmlUrl: `https://github.com/owner/${name}/issues/${issueNumber}`,
  labels,
  updatedAt,
});

export const ISSUES: Record<string, GitHubIssue[]> = {
  "repo-name": [
    issue("repo-name", 42, "Add a retry budget to the uploader", ["enhancement"], "2026-11-12T09:30:00+01:00"),
    issue("repo-name", 41, "Document the label rules", ["docs"], "2026-11-10T16:05:00+01:00"),
    issue("repo-name", 37, "Flaky upload test", ["bug", "flaky"], "2026-11-02T11:42:00+01:00"),
  ],
  "other-repo": [issue("other-repo", 8, "Drop the legacy config loader", [], "2026-11-09T08:00:00+01:00")],
  "docs-site": [],
};

const PROMPTS = [
  "Work issue #42: Add a retry budget to the uploader.",
  "Address the review comments on the pull request.",
  "Rebase on main and make the flaky upload test deterministic.",
];

export const turnsFor = (
  session: PlacedSession,
  last: Exclude<Turn["state"], "Unknown"> = session.state === "Running" ? "Running" : "Completed",
): Turn[] =>
  PROMPTS.map((prompt, index): Turn => {
    const state = index === PROMPTS.length - 1 ? last : "Completed";
    const base = {
      turnId: turnId(session.sessionId, index + 1),
      tenantId: session.tenantId,
      sessionId: session.sessionId,
      boxId: session.boxId,
      prompt,
      lineCount: [1210, 388, state === "Failed" ? 41 : 214][index] ?? 0,
      createdAt: session.createdAt + index * 600_000,
      updatedAt: session.createdAt + index * 600_000 + 360_000,
    };
    if (state !== "Failed") return { ...base, state };
    return {
      ...base,
      state,
      reason: "HostDropped",
      detail:
        "The host disconnected while the turn was running. Check that the host is online, then send the turn again.",
      failedAt: "2026-11-15T14:03:12+01:00",
    };
  });

const COMPACT = [
  "I'll read the uploader module and its tests first.",
  "[Read] src/upload.ts",
  "[Bash] npm test -- upload",
  "The tests pass. Adding the budget to the config schema.",
  "[Edit] src/config.ts",
  "Opening a draft pull request that closes #42.",
];

const RAW = COMPACT.map((text) =>
  JSON.stringify(
    text.startsWith("[")
      ? { type: "assistant", message: { content: [{ type: "tool_use", name: text.slice(1, text.indexOf("]")) }] } }
      : { type: "assistant", message: { content: [{ type: "text", text }] } },
  ),
);

export const turnFakes = (
  turns: Turn[],
): Pick<TumpelApi, "listTurns" | "getTurn" | "listSnapshots" | "listCredentialHandovers"> => ({
  listTurns: async () => turns.toReversed(),
  listSnapshots: async () => [],
  listCredentialHandovers: async () => [],
  getTurn: async (turnId) => {
    const turn = turns.find((item) => item.turnId === turnId);
    if (turn === undefined) throw notFound("turn", turnId);
    return turn;
  },
});

export const statusOf = (session: Session): SessionStatus => ({
  sessionId: session.sessionId,
  label: sessionLabel(session),
  state: session.state,
  enteredAt: new Date(session.updatedAt).toISOString(),
  personaId: session.personaId,
  repository: session.repository,
  tags: session.tags,
  lastTurn: {
    turnId: session.lastTurnId,
    changedAt: session.lastTurnAt,
    state: session.state === "Running" ? "Running" : "Completed",
  },
  waitingTurns: 0,
});

const VIEW_PAGE_SIZE = 20;

export const viewOf =
  (
    api: Pick<TumpelApi, "getSession" | "listTurns" | "listSnapshots" | "listCredentialHandovers" | "listStopFailures">,
  ): TumpelApi["getSessionView"] =>
  async (sessionId) => {
    const whole = <T>(items: T[]) => ({ items, nextCursor: null });
    const turns = await api.listTurns(sessionId);
    const newest = turns.slice(0, VIEW_PAGE_SIZE);
    return {
      session: await api.getSession(sessionId),
      turns: { items: newest, nextCursor: turns.length > newest.length ? (newest.at(-1)?.turnId ?? null) : null },
      snapshots: whole(await api.listSnapshots(sessionId)),
      credentialHandovers: whole(await api.listCredentialHandovers(sessionId)),
      stopFailures: whole(await api.listStopFailures(sessionId)),
      triggers: whole([]),
    };
  };

export const FIRST_LINE = 1600;

export const transcriptPage = (
  session: PlacedSession,
  query: TranscriptQuery,
  finished: boolean,
  now: number,
): TranscriptPage => {
  const compact = query.compact === true;
  const turnId = query.turnId ?? "";
  const lines = (compact ? COMPACT : RAW).map((text, index) => ({
    sessionId: session.sessionId,
    lineSeq: FIRST_LINE + index,
    tenantId: session.tenantId,
    turnId,
    text,
    createdAt: now,
  }));
  const after = query.after ?? 0;
  const fresh = lines.filter((line) => line.lineSeq > after);
  const cursor = fresh.at(-1)?.lineSeq ?? after;
  const sessionState = session.state;
  if (!compact) return { form: "Raw", sessionState, lines: fresh, cursor, finished };
  const kept = fresh.map(({ lineSeq, text }) => ({ lineSeq, text }));
  const turns = kept.length === 0 ? [] : [{ turnId, lines: kept }];
  return { form: "Compact", sessionId: session.sessionId, sessionState, turns, cursor, finished };
};

const notFound = (what: string, id: string) =>
  new ApiFailure({
    kind: "Problem",
    status: 404,
    problem: {
      code: "NotFound",
      title: `No ${what} with this id in this tenant`,
      detail: `No ${what} ${id}.`,
      fix: "Open Sessions and pick one.",
    },
  });

export const sessionFakes = (sessions: PlacedSession[], personas: Persona[], now: number): SessionApi => {
  const find = (sessionId: string): PlacedSession => {
    const found = sessions.find((item) => item.sessionId === sessionId);
    if (found === undefined) throw notFound("session", sessionId);
    return found;
  };
  return {
    getSession: async (sessionId) => find(sessionId),
    patchSession: async (sessionId, { boxMemoryMib }) => ({ ...find(sessionId), boxMemoryMib }),
    setSessionTitle: async (sessionId, title) => ({ ...find(sessionId), title }),
    startSession: async (body) => {
      const base = sessions[0];
      if (base === undefined) throw notFound("session", "ses_new");
      const session: PlacedSession = { ...base, ...body, sessionId: "ses_new", name: "brave otter", state: "Starting" };
      const first = turnsFor(session, "Offered")[0];
      if (first === undefined) throw notFound("turn", "first");
      return { session, turn: { ...first, prompt: body.prompt } };
    },
    startSessionFromIssue: async (body) => {
      const base = sessions[0];
      if (base === undefined) throw notFound("session", "ses_new");
      const picked = ISSUES[body.name]?.find((item) => item.issueNumber === body.issueNumber);
      if (picked === undefined) throw notFound("issue", String(body.issueNumber));
      const branch = `ticket/${picked.issueNumber}-placeholder-branch`;
      const session: PlacedSession = {
        ...base,
        personaId: body.personaId,
        model: body.model,
        repository: `https://github.com/${body.owner}/${body.name}`,
        sessionId: "ses_new",
        name: "brave otter",
        state: "Starting",
      };
      const first = turnsFor(session, "Offered")[0];
      if (first === undefined) throw notFound("turn", "first");
      return {
        session,
        turn: first,
        issue: {
          sessionId: "ses_new",
          issueNumber: picked.issueNumber,
          title: picked.title,
          htmlUrl: picked.htmlUrl,
          branch,
        },
      };
    },
    stopSession: async (sessionId) => ({ ...find(sessionId), state: "Stopping" }),
    archiveSession: async (sessionId) => {
      const { name: _, ...archived } = find(sessionId);
      return { ...archived, state: "Archived" };
    },
    archiveSessions: async (sessionIds) =>
      sessionIds.map((sessionId) => ({
        kind: "Edited",
        sessionId,
        session: { ...find(sessionId), state: "Archived" },
      })),
    listTurns: async (sessionId) => turnsFor(find(sessionId)).toReversed(),
    listSteers: async () => [],
    getTurn: async (turnId) => {
      const turn = sessions.flatMap((session) => turnsFor(session)).find((item) => item.turnId === turnId);
      if (turn === undefined) throw notFound("turn", turnId);
      return turn;
    },
    steerTurn: async (turnId, prompt) => ({
      steerId: `${turnId}-steer`,
      turnId,
      prompt,
      state: "Pending",
      createdAt: now,
    }),
    cancelTurn: async (turnId) => {
      throw notFound("waiting turn", turnId);
    },
    sendTurn: async (sessionId, prompt) => ({
      turnId: turnId(sessionId, 4),
      tenantId: find(sessionId).tenantId,
      sessionId,
      boxId: find(sessionId).boxId,
      prompt,
      state: "Offered",
      lineCount: 0,
      createdAt: now,
      updatedAt: now,
    }),
    readTranscript: async (sessionId, query) => {
      const session = find(sessionId);
      const turn = turnsFor(session).find((item) => item.turnId === query.turnId);
      return transcriptPage(session, query, turn === undefined || turn.state === "Completed", now);
    },
    listSnapshots: async (sessionId) => {
      const session = find(sessionId);
      return [
        {
          snapshotId: "snp_1",
          tenantId: session.tenantId,
          sessionId,
          boxId: session.boxId,
          turnId: turnId(sessionId, 1),
          snapshotSeq: 1,
          storageKey: "placeholder/1",
          outcome: { state: "Stored", uploadedBytes: 44_040_192 },
          createdAt: session.createdAt + 360_000,
          updatedAt: session.createdAt + 360_000,
        },
        {
          snapshotId: "snp_2",
          tenantId: session.tenantId,
          sessionId,
          boxId: session.boxId,
          turnId: turnId(sessionId, 2),
          snapshotSeq: 2,
          storageKey: "placeholder/2",
          outcome: {
            state: "Failed",
            reason: "UploadExpired",
            detail: "The upload URL expired before the host finished. The next snapshot retries the upload.",
            failedAt: "2026-11-15T13:41:02+01:00",
          },
          createdAt: session.createdAt + 960_000,
          updatedAt: session.createdAt + 960_000,
        },
        {
          snapshotId: "snp_3",
          tenantId: session.tenantId,
          sessionId,
          boxId: session.boxId,
          turnId: turnId(sessionId, 3),
          snapshotSeq: 3,
          storageKey: "placeholder/3",
          outcome: { state: "Stored", uploadedBytes: 1_887_437 },
          createdAt: session.createdAt + 1_560_000,
          updatedAt: session.createdAt + 1_560_000,
        },
      ];
    },
    listCredentialHandovers: async (sessionId) => {
      const session = find(sessionId);
      return [1, 2, 3].map((index) => ({
        credentialHandoverId: `chd_${index}`,
        tenantId: session.tenantId,
        sessionId,
        turnId: turnId(sessionId, index),
        hostId: session.hostId,
        boxId: session.boxId,
        variableNames: index === 1 ? ["CLAUDE_CODE_OAUTH_TOKEN"] : ["CLAUDE_CODE_OAUTH_TOKEN", "NPM_TOKEN"],
        repositoryCredentialSource: index === 1 ? "SecretSet" : "GitHubApp",
        createdAt: session.createdAt + (index - 1) * 600_000,
      }));
    },
    listStopFailures: async () => [],
    listPersonas: async () => personas.map(personaSummary),
    listRepositories: async () => REPOSITORIES,
    listIssues: async ({ name }) => ISSUES[name] ?? [],
    getGitHubConnection: async () => ({
      tenantId: sessions[0]?.tenantId ?? "",
      app: { state: "Ready", appSlug: "example" },
    }),
    listGitHubInstallations: async () => [
      {
        installationId: 1,
        tenantId: sessions[0]?.tenantId ?? "",
        accountLogin: "owner",
        accountType: "User",
        status: "Active",
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
};

const QUEUED_TURN: Turn = {
  turnId: "trn_ses_queued_1",
  tenantId: "tnt_placeholder01",
  sessionId: "ses_queued",
  boxId: "box_ses_queued",
  prompt: "Work issue #42: Add a retry budget to the uploader.",
  state: "Offered",
  lineCount: 0,
  createdAt: Date.parse("2026-11-15T13:58:11+01:00"),
  updatedAt: Date.parse("2026-11-15T13:58:11+01:00"),
};

export const QUEUED: Session = {
  sessionId: "ses_queued",
  tenantId: "tnt_placeholder01",
  principalId: "prn_placeholder01",
  personaId: "prs_placeholder01",
  repository: "https://github.com/owner/repo-name",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_placeholder01" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "placeholder-model",
  boxRetention: "Auto",
  boxMemoryMib: 4096,
  state: "Queued",
  lastTurnId: QUEUED_TURN.turnId,
  lastTurnState: "Offered",
  lastTurnAt: "2026-11-15T12:58:11.000Z",
  lastTurn: QUEUED_TURN,
  createdAt: QUEUED_TURN.createdAt,
  updatedAt: QUEUED_TURN.createdAt,
};

const QUEUED_FAILED_TURN: Turn = {
  ...QUEUED_TURN,
  turnId: "trn_ses_queued_failed_1",
  sessionId: "ses_queued_failed",
  boxId: "box_ses_queued_failed",
  state: "Failed",
  reason: "PoolExhausted",
  detail: "no host of this tenant can take this box any more: host-a was revoked while the start waited",
  failedAt: "2026-11-15T13:59:40+01:00",
};

export const QUEUED_FAILED: Session = {
  ...QUEUED,
  sessionId: "ses_queued_failed",
  lastTurnId: QUEUED_FAILED_TURN.turnId,
  lastTurnState: "Failed",
  lastTurn: QUEUED_FAILED_TURN,
};
