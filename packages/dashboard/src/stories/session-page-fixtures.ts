import type {
  CredentialHandover,
  Decoded,
  Session,
  Snapshot,
  Steer,
  StopFailure,
  TranscriptText,
  Turn,
} from "../api/port";
import type { CostTally, TurnWaterfall } from "../metrics";
import { TENANT_ID } from "./harness";

export type Subscription = Decoded<"SubscriptionSchema">;
export type RawLine = { lineSeq: number; text: string };
export type Sender = "You" | "Foreman" | "Trigger";
export type PlacedSteer = { steer: Steer; sender: Sender; afterLine: number };

export type TurnTranscript = {
  turn: Turn;
  sender: Sender;
  steers: PlacedSteer[];
  lines: TranscriptText[];
  raw: RawLine[];
};

export type SessionDetails = {
  startup: TurnWaterfall[];
  cost: Map<string, CostTally>;
  snapshots: Snapshot[];
  handovers: CredentialHandover[];
  stopFailures: StopFailure[];
  subscription: Subscription | null;
};

export type DesignSession = {
  session: Session;
  transcript: TurnTranscript[];
  upcoming: { line: TranscriptText; raw: RawLine }[];
  details: SessionDetails;
};

export const NOW = Date.parse("2026-11-15T14:02:11+01:00");
export const PERSONA_NAMES = [
  { personaId: "prs_builder", name: "Builder" },
  { personaId: "prs_foreman", name: "Foreman" },
  { personaId: "prs_writer", name: "Writer" },
];

const MINUTE = 60_000;
const HOUR = 60;
const DAY = 24 * HOUR;
const at = (minutesAgo: number): number => NOW - minutesAgo * MINUTE;
const isoAt = (minutesAgo: number): string => new Date(at(minutesAgo)).toISOString();

type Part =
  | { kind: "Text"; text: string }
  | { kind: "Report"; text: string }
  | { kind: "ToolCall"; tool: string; argument: string };
const says = (text: string): Part => ({ kind: "Text", text });
const calls = (tool: string, argument: string): Part => ({ kind: "ToolCall", tool, argument });
const reports = (text: string): Part => ({ kind: "Report", text });

const rawOf = (part: Part): string => {
  if (part.kind === "Report") return JSON.stringify({ type: "result", subtype: "success", result: part.text });
  const content =
    part.kind === "Text"
      ? { type: "text", text: part.text }
      : { type: "tool_use", name: part.tool, input: { argument: part.argument } };
  return JSON.stringify({ type: "assistant", message: { content: [content] } });
};

const linesFrom = (firstLine: number, parts: Part[]): { line: TranscriptText; raw: RawLine }[] =>
  parts.map((part, index) => {
    const lineSeq = firstLine + index;
    const text = part.kind === "ToolCall" ? `[${part.tool}] ${part.argument}` : part.text;
    return { line: { lineSeq, text, parts: [part] }, raw: { lineSeq, text: rawOf(part) } };
  });

type TurnEnd =
  | { state: "Completed" | "Running" | "Offered" }
  | { state: "Failed"; reason: "TurnTimedOut"; detail: string };

const turn = (
  sessionId: string,
  index: number,
  prompt: string,
  startedAgo: number,
  minutes: number,
  parts: Part[],
  {
    sender = "You",
    end = { state: "Completed" },
    steers = [],
  }: { sender?: Sender; end?: TurnEnd; steers?: { prompt: string; ago: number; after: number }[] } = {},
): TurnTranscript => {
  const turnId = `trn_${sessionId}_${index}`;
  const firstLine = index * 1000;
  const lines = linesFrom(firstLine, parts);
  const base = {
    turnId,
    tenantId: TENANT_ID,
    sessionId,
    boxId: `box_${sessionId}`,
    prompt,
    lineCount: parts.length,
    createdAt: at(startedAgo),
    updatedAt: at(startedAgo - minutes),
  };
  return {
    turn: end.state === "Failed" ? { ...base, ...end, failedAt: isoAt(startedAgo - minutes) } : { ...base, ...end },
    sender,
    steers: steers.map((steer, position) => ({
      sender,
      afterLine: firstLine + steer.after,
      steer: {
        steerId: `${turnId}_steer_${position}`,
        turnId,
        prompt: steer.prompt,
        state: "Delivered",
        createdAt: at(steer.ago),
      },
    })),
    lines: lines.map(({ line }) => line),
    raw: lines.map(({ raw }) => raw),
  };
};

type SessionFields = {
  sessionId: string;
  state: Exclude<Session["state"], "Unrecognised" | "Unknown">;
  repo: string;
  ago: number;
  startedAgo: number;
} & Partial<Pick<Session, "name" | "origin" | "personaId" | "tags" | "spineItem">>;

const designed = (
  { repo, ago, startedAgo, ...fields }: SessionFields,
  transcript: [TurnTranscript, ...TurnTranscript[]],
  { upcoming = [], details = {} }: { upcoming?: Part[]; details?: Partial<SessionDetails> } = {},
): DesignSession => {
  const last = transcript.at(-1)?.turn ?? transcript[0].turn;
  return {
    session: {
      tenantId: TENANT_ID,
      principalId: "prn_placeholder01",
      personaId: "prs_builder",
      repository: `https://github.com/${repo}`,
      origin: { kind: "Prompt" },
      startedBy: { kind: "Person", principalId: "prn_placeholder01" },
      tags: [],
      harness: "ClaudeCode",
      harnessVersion: "2.1.4",
      model: "claude-opus-5-6",
      boxRetention: "Auto",
      hostId: "hst_placeholder01",
      boxId: `box_${fields.sessionId}`,
      lastTurnId: last.turnId,
      lastTurnState: last.state,
      lastTurnAt: isoAt(ago),
      lastTurn: last,
      createdAt: at(startedAgo),
      updatedAt: at(ago),
      ...fields,
    },
    transcript,
    upcoming: linesFrom(transcript.length * 1000 + 500, upcoming),
    details: { ...detailsOf(transcript), ...details },
  };
};

const PHASE_SECONDS: [string, number][] = [
  ["Claim", 0.6],
  ["Restore", 2.4],
  ["Boot", 1.9],
  ["Clone", 3.1],
  ["FirstOutput", 4.2],
];

const startupOf = ({ turn: { turnId, createdAt } }: TurnTranscript, index: number): TurnWaterfall => {
  const pace = 1 - Math.min(index, 3) * 0.18;
  let elapsed = 0;
  const bars = PHASE_SECONDS.map(([phase, seconds]) => {
    const bar = { phase, startSeconds: elapsed, seconds: seconds * pace };
    elapsed += bar.seconds;
    return bar;
  });
  return { turnId, startedAt: createdAt, startupSeconds: elapsed, totalSeconds: elapsed, bars };
};

const COSTS = [420_000, 790_000, 260_000, 510_000];
const costAt = (index: number): number => COSTS[index % COSTS.length] ?? 0;

const detailsOf = (transcript: TurnTranscript[]): SessionDetails => {
  const started = transcript.filter(({ turn }) => turn.state !== "Offered");
  const ended = started.filter(({ turn }) => turn.state !== "Running");
  return {
    startup: started.map(startupOf),
    cost: new Map(
      ended.map(({ turn }, index) => [turn.turnId, { billed: costAt(index), notBilled: 0, reported: true }]),
    ),
    snapshots: ended.map(({ turn }, index) => ({
      snapshotId: `snp_${turn.turnId}`,
      tenantId: TENANT_ID,
      sessionId: turn.sessionId,
      boxId: turn.boxId,
      turnId: turn.turnId,
      snapshotSeq: index + 1,
      storageKey: `placeholder/${index + 1}`,
      outcome:
        index === 1
          ? {
              state: "Failed",
              reason: "UploadExpired",
              detail: "The upload took too long. The next snapshot sends these files again.",
              failedAt: new Date(turn.updatedAt).toISOString(),
            }
          : { state: "Stored", uploadedBytes: 44_040_192 / (index + 1) },
      createdAt: turn.updatedAt,
      updatedAt: turn.updatedAt,
    })),
    handovers: started.map(({ turn }, index) => ({
      credentialHandoverId: `chd_${turn.turnId}`,
      tenantId: TENANT_ID,
      sessionId: turn.sessionId,
      turnId: turn.turnId,
      hostId: "hst_placeholder01",
      boxId: turn.boxId,
      variableNames: index === 0 ? ["CLAUDE_CODE_OAUTH_TOKEN"] : ["CLAUDE_CODE_OAUTH_TOKEN", "NPM_TOKEN"],
      repositoryCredentialSource: "GitHubApp",
      createdAt: turn.createdAt,
    })),
    stopFailures: [],
    subscription: null,
  };
};

const RUNNING = designed(
  { sessionId: "ses_running", name: "wise owl", state: "Running", repo: "acme/payments-api", ago: 0, startedAgo: 38 },
  [
    turn(
      "ses_running",
      1,
      "Webhook deliveries are lost when the receiver is down. Retry them with a growing delay, and keep the delivery log append-only.",
      38,
      16,
      [
        says("I'll start with how deliveries are sent today."),
        calls("Grep", "deliverWebhook src"),
        calls("Read", "src/webhooks/deliver.ts"),
        says(
          "One row is written per attempt, and a failed attempt is never picked up again.\n\nMy plan: the queue schedules the next attempt after 30 seconds, 2 minutes, 10 minutes, 1 hour and 6 hours. After the fifth failure the delivery is marked Dead.",
        ),
        calls("Edit", "src/webhooks/queue.ts"),
        calls("Write", "src/webhooks/schedule.ts"),
        calls("Bash", "npm test -- webhooks"),
        says("The retries work and all 23 tests pass. Shall I also show dead deliveries on the page?"),
        reports("Turn 1 finished in 16 min. $0.42"),
      ],
    ),
    turn(
      "ses_running",
      2,
      "Yes, show them. Then open one pull request.",
      9,
      9,
      [
        says("I'll add a filter for dead deliveries to the list."),
        calls("Read", "src/pages/deliveries.tsx"),
        calls("Edit", "src/pages/deliveries.tsx"),
        says("I'll put the resend button on each row, next to the time."),
        calls("Edit", "src/pages/delivery-row.tsx"),
      ],
      {
        end: { state: "Running" },
        steers: [{ prompt: "Put a resend button on each dead delivery too.", ago: 5, after: 2 }],
      },
    ),
  ],
  {
    upcoming: [
      calls("Bash", "npm test -- deliveries webhooks"),
      says("All 27 tests pass. I'll push the branch and open the pull request."),
      calls("Bash", "git push -u origin webhook-retries"),
      calls("Bash", "gh pr create --draft --fill"),
      says("The pull request is open as a draft. I'm waiting for its checks."),
    ],
  },
);

const IDLE = designed(
  { sessionId: "ses_idle", name: "quiet heron", state: "Idle", repo: "acme/web", ago: 12, startedAgo: 41 },
  [
    turn("ses_idle", 1, "Why does the settings page take four seconds to open?", 41, 7, [
      says("I'll measure the page first."),
      calls("Bash", "npm run profile -- /settings"),
      says(
        "The page loads every member of the team before it draws anything. That one request takes 3.4 of the 4 seconds.",
      ),
      reports("Turn 1 finished in 7 min. $0.42"),
    ]),
    turn("ses_idle", 2, "Load the members after the page shows.", 26, 14, [
      calls("Edit", "src/pages/settings.tsx"),
      calls("Bash", "npm test -- settings"),
      calls("Bash", "npm run profile -- /settings"),
      says("The settings page now opens in 0.6 seconds. The members show up a moment later. I pushed the change."),
      reports("Turn 2 finished in 14 min. $0.79"),
    ]),
  ],
);

const TURN_FAILED = designed(
  { sessionId: "ses_failed", name: "brave otter", state: "Idle", repo: "acme/web", ago: 25, startedAgo: 265 },
  [
    turn(
      "ses_failed",
      1,
      "The checkout test fails about one run in five on Safari. Find out why and fix it.",
      265,
      240,
      [
        says("I'll run the test in a loop to see it fail."),
        calls("Bash", "npx playwright test checkout --repeat-each 20 --project webkit"),
        says("The test clicks Pay before the card field is ready. On Safari that field loads later."),
        calls("Edit", "e2e/checkout.spec.ts"),
        says("The test now waits for the card field. I'm running the whole suite 20 times to prove it."),
        calls("Bash", "npx playwright test --repeat-each 20"),
      ],
      {
        end: {
          state: "Failed",
          reason: "TurnTimedOut",
          detail: "It reached the limit of 4 hours while a command was still running, so Tumpel stopped it.",
        },
      },
    ),
  ],
);

const QUEUED = designed(
  { sessionId: "ses_queued", name: "bright finch", state: "Queued", repo: "acme/docs", ago: 4, startedAgo: 4 },
  [
    turn("ses_queued", 1, "Rewrite the install guide so a newcomer can follow it on a phone.", 4, 0, [], {
      end: { state: "Offered" },
    }),
  ],
);

const ARCHIVED = designed(
  {
    sessionId: "ses_archived",
    state: "Archived",
    repo: "acme/web",
    ago: 6 * DAY,
    startedAgo: 7 * DAY,
    origin: {
      kind: "Issue",
      issueNumber: 97,
      title: "Remember the chosen language",
      htmlUrl: "https://github.com/acme/web/issues/97",
      branch: "ticket/97-remember-language",
    },
  },
  [
    turn("ses_archived", 1, "Work on issue 97: Remember the chosen language.", 7 * DAY, 22, [
      calls("Grep", "language src"),
      says("The language is kept in memory only, so a reload loses it. I'll store it with the other preferences."),
      calls("Edit", "src/preferences.ts"),
      calls("Bash", "npm test -- preferences"),
      says("The language now survives a reload. The pull request is open."),
      reports("Turn 1 finished in 22 min. $0.42"),
    ]),
  ],
);

const FROM_ISSUE = designed(
  {
    sessionId: "ses_issue",
    name: "calm badger",
    state: "Idle",
    repo: "acme/payments-api",
    ago: 48,
    startedAgo: 95,
    origin: {
      kind: "Issue",
      issueNumber: 128,
      title: "Show the tax on every invoice line",
      htmlUrl: "https://github.com/acme/payments-api/issues/128",
      branch: "ticket/128-tax-per-line",
    },
    spineItem: "https://tracker.example.com/items/tax-per-line",
  },
  [
    turn("ses_issue", 1, "Work on issue 128: Show the tax on every invoice line.", 95, 47, [
      says("The issue asks for the tax on each line and in the total. I'll read how invoices are drawn."),
      calls("Read", "src/invoices/render.ts"),
      calls("Read", "src/invoices/tax.ts"),
      calls("Edit", "src/invoices/render.ts"),
      calls("Bash", "npm test -- invoices"),
      says("Each line now shows its tax, and the lines add up to the total. The pull request closes the issue."),
      reports("Turn 1 finished in 47 min. $0.42"),
    ]),
  ],
);

const longTurn = (index: number, prompt: string, command: string, result: string): TurnTranscript =>
  turn("ses_long", index, prompt, 9 * HOUR - index * 58, 31, [
    says("I'll look at the code first."),
    calls("Grep", "date src"),
    calls("Edit", `src/dates/step-${index}.ts`),
    calls("Bash", command),
    says(result),
    reports(`Turn ${index} finished in 31 min. $0.${35 + index * 5}`),
  ]);

const LONG = designed(
  { sessionId: "ses_long", name: "patient tortoise", state: "Idle", repo: "acme/web", ago: 45, startedAgo: 9 * HOUR },
  [
    longTurn(1, "List every date call in the app.", "grep -rn 'moment(' src", "There are 41 calls in 18 files."),
    longTurn(2, "Start with the calendar.", "npm test -- calendar", "The calendar is done and its 12 tests pass."),
    longTurn(3, "Now the reports.", "npm test -- reports", "The reports are done. One test expected old month names."),
    longTurn(4, "Do the emails next.", "npm test -- emails", "The emails are done. Their dates read the same."),
    longTurn(5, "Take the import screen.", "npm test -- import", "The import reads all three date formats again."),
    longTurn(6, "Move the time zone helper.", "npm test -- time-zone", "It is moved. Two new tests cover summer time."),
    longTurn(7, "Remove the old library.", "npm uninstall moment", "It is gone. The app is 68 KB smaller."),
    longTurn(8, "Run everything once more.", "npm run check && npm test", "All checks pass. It is ready for review."),
  ],
);

const FOREMAN = designed(
  {
    sessionId: "ses_foreman",
    name: "steady heron",
    state: "Idle",
    repo: "acme/payments-api",
    ago: 18,
    startedAgo: 26 * HOUR,
    personaId: "prs_foreman",
    tags: ["crew:webhooks"],
    spineItem: "https://tracker.example.com/items/webhooks-that-arrive",
  },
  [
    turn(
      "ses_foreman",
      1,
      "Make webhooks arrive, even when the receiver is down. Split the work over the crew.",
      26 * HOUR,
      12,
      [
        says("I split the work in three parts: retries, a page for dead deliveries, and an alert."),
        calls("tumpel_session_start", "Retry failed deliveries"),
        calls("tumpel_session_start", "Show dead deliveries"),
        reports("Turn 1 finished in 12 min. $0.42"),
      ],
    ),
    turn(
      "ses_foreman",
      2,
      "A crew session finished its turn: Retry failed deliveries.",
      6 * HOUR,
      8,
      [
        calls("Bash", "gh pr checks 231"),
        says("The retries are merged. The page for dead deliveries is still in review."),
        reports("Turn 2 finished in 8 min. $0.79"),
      ],
      { sender: "Trigger" },
    ),
    turn(
      "ses_foreman",
      3,
      "A crew session finished its turn: Show dead deliveries.",
      24,
      6,
      [
        calls("Bash", "gh pr checks 236"),
        says("The page is merged too. I started the last part, the alert for dead deliveries."),
        reports("Turn 3 finished in 6 min. $0.26"),
      ],
      { sender: "Trigger" },
    ),
  ],
  {
    details: {
      stopFailures: [
        {
          stopFailureId: "stf_1",
          tenantId: TENANT_ID,
          sessionId: "ses_foreman",
          reason: "NotAnswered",
          detail: "The host did not answer the stop, so the session kept its box.",
          failedAt: isoAt(5 * HOUR),
          createdAt: at(5 * HOUR),
        },
      ],
      subscription: {
        subscriptionId: "sub_1",
        tenantId: TENANT_ID,
        sessionId: "ses_foreman",
        prompt: "Read each finished turn, merge what is ready, and start the next part.",
        goal: "Every webhook arrives or shows as dead, and all three parts are merged.",
        events: ["TurnCompleted", "TurnFailed", "SessionFailed"],
        crewTags: ["crew:webhooks"],
        crewId: "crw_placeholder01",
        spineItem: "https://tracker.example.com/items/webhooks-that-arrive",
        expiresAt: isoAt(-52 * HOUR),
        cursorEventId: 482,
        crewFailuresInARow: 0,
        deliveryFailuresInARow: 0,
        createdAt: at(26 * HOUR),
        updatedAt: at(18),
        state: "Active",
      },
    },
  },
);

const quiet = (
  fields: Pick<SessionFields, "sessionId" | "name" | "state" | "repo" | "ago">,
  prompt: string,
  answer: string,
): DesignSession =>
  designed({ ...fields, startedAgo: fields.ago + 30 }, [
    turn(fields.sessionId, 1, prompt, fields.ago + 30, 30, [says(answer), reports("Turn 1 finished in 30 min. $0.42")]),
  ]);

export const DESIGN_SESSIONS: DesignSession[] = [
  RUNNING,
  QUEUED,
  IDLE,
  FOREMAN,
  TURN_FAILED,
  LONG,
  FROM_ISSUE,
  quiet(
    { sessionId: "ses_stopped", name: "gentle moose", state: "Stopped", repo: "acme/docs", ago: 5 * HOUR },
    "Fix the broken links.",
    "All 14 links work again.",
  ),
  quiet(
    { sessionId: "ses_suspended", name: "swift lark", state: "Suspended", repo: "acme/web", ago: 9 * HOUR },
    "Make every icon the same size.",
    "Every icon is now 18 pixels wide.",
  ),
  quiet(
    { sessionId: "ses_refunds", name: "merry seal", state: "Stopped", repo: "acme/payments-api", ago: DAY },
    "Document the refunds API.",
    "The refunds page is live.",
  ),
  ARCHIVED,
];

const PAGE_SIZE = 8;

export type SessionQuery = { search: string; state: Session["state"] | null; personaId: string | null; pages: number };

export const sessionTitle = ({ origin, name, sessionId }: Session): string =>
  origin.kind === "Issue" ? origin.title : (name ?? sessionId);

export const answerSessionList = (
  sessions: DesignSession[],
  { search, state, personaId, pages }: SessionQuery,
): { items: Session[]; more: boolean } => {
  const words = search.trim().toLowerCase();
  const matching = sessions
    .map(({ session }) => session)
    .filter((item) => state === null || item.state === state)
    .filter((item) => personaId === null || item.personaId === personaId)
    .filter((item) => `${sessionTitle(item)} ${item.name ?? ""} ${item.repository}`.toLowerCase().includes(words))
    .sort((left, right) => right.updatedAt - left.updatedAt);
  const shown = pages * PAGE_SIZE;
  return { items: matching.slice(0, shown), more: matching.length > shown };
};
