import type {
  CompactToolOutcome,
  CredentialHandover,
  Session,
  Snapshot,
  Steer,
  StopFailure,
  Subscription,
  TranscriptText,
  Turn,
} from "../api/port";
import { NOW, TENANT_ID } from "./harness";

export type RawLine = { lineSeq: number; text: string };

export type TurnTranscript = {
  turn: Turn;
  steers: Steer[];
  lines: TranscriptText[];
  outcomes: Required<CompactToolOutcome>[];
  raw: RawLine[];
};

export type SessionDetails = {
  snapshots: Snapshot[];
  handovers: CredentialHandover[];
  stopFailures: StopFailure[];
  subscription: Subscription | null;
};

export type DesignSession = {
  session: Session;
  transcript: TurnTranscript[];
  upcoming: WrittenLine[];
  details: SessionDetails;
};

export const PERSONA_NAMES = [
  { personaId: "prs_builder", name: "Builder" },
  { personaId: "prs_foreman", name: "Foreman" },
  { personaId: "prs_writer", name: "Writer" },
];

const MINUTE = 60_000;
const HOUR = 60;
const DAY = 24 * HOUR;
export const at = (minutesAgo: number): number => NOW - minutesAgo * MINUTE;
export const isoAt = (minutesAgo: number): string => new Date(at(minutesAgo)).toISOString();

export type Part =
  | { kind: "Text"; text: string }
  | { kind: "Report"; text: string; usage: { costMicroUsd: number } }
  | ToolCallPart;

export interface ToolResult {
  text?: string;
  failed?: boolean;
  isCut?: boolean;
}

export interface ToolCallPart {
  kind: "ToolCall";
  tool: string;
  argument: string;
  argumentName?: string;
  description?: string;
  result?: ToolResult | "Running";
}

interface WrittenLine {
  line: TranscriptText;
  raw: RawLine;
  outcome?: Required<CompactToolOutcome>;
}

const writtenPart = (part: Part, lineSeq: number): Pick<TranscriptText, "parts"> & Pick<WrittenLine, "outcome"> => {
  if (part.kind !== "ToolCall" || part.result === undefined) return { parts: [part] };
  const { result, ...call } = part;
  const callId = `call_${lineSeq}`;
  const parts = [{ ...call, callId }];
  if (result === "Running") return { parts };
  const { text = "", failed = false, isCut = false } = result;
  return { parts, outcome: { callId, lineSeq: lineSeq + 1, failed, text, isCut } };
};
export const says = (text: string): Part => ({ kind: "Text", text });
export const calls = (tool: string, argument: string): Part => ({ kind: "ToolCall", tool, argument });
export const costs = (costMicroUsd: number): Part => ({ kind: "Report", text: "[result]", usage: { costMicroUsd } });

const rawOf = (part: Part): string => {
  if (part.kind === "Report") return JSON.stringify({ type: "result", subtype: "success", result: part.text });
  const content =
    part.kind === "Text"
      ? { type: "text", text: part.text }
      : { type: "tool_use", name: part.tool, input: { argument: part.argument } };
  return JSON.stringify({ type: "assistant", message: { content: [content] } });
};

const linesFrom = (firstLine: number, parts: Part[], writtenAgo: (index: number) => number): WrittenLine[] =>
  parts.map((part, index) => {
    const lineSeq = firstLine + index * 2;
    const written = writtenPart(part, lineSeq);
    const text = part.kind === "ToolCall" ? `[${part.tool}] ${part.argument}` : part.text;
    return {
      line: { lineSeq, text, parts: written.parts, createdAt: at(writtenAgo(index)) },
      raw: { lineSeq, text: rawOf(part) },
      outcome: written.outcome,
    };
  });

type TurnEnd =
  | { state: "Completed" | "Running" | "Offered" }
  | { state: "Failed"; reason: "TurnTimedOut" | "HarnessOutOfMemory" | "NoFirstOutput"; detail: string };

export const turn = (
  sessionId: string,
  index: number,
  prompt: string,
  startedAgo: number,
  minutes: number,
  parts: Part[],
  {
    end = { state: "Completed" },
    steers = [],
    sender = { kind: "Person", principalId: "prn_placeholder01" },
  }: { end?: TurnEnd; steers?: { prompt: string; ago: number }[]; sender?: Turn["sender"] } = {},
): TurnTranscript => {
  const turnId = `trn_${sessionId}_${index}`;
  const firstLine = index * 1000 + 1;
  const lines = linesFrom(firstLine, parts, (index) => startedAgo - (minutes * index) / parts.length);
  const reports = parts.flatMap((part) => (part.kind === "Report" ? [part.usage.costMicroUsd] : []));
  const base = {
    turnId,
    tenantId: TENANT_ID,
    sessionId,
    boxId: `box_${sessionId}`,
    sender,
    prompt,
    lineCount: parts.length,
    createdAt: at(startedAgo),
    updatedAt: at(startedAgo - minutes),
    ...(reports.length > 0 && {
      cost: { costBasis: "Billed" as const, costMicroUsd: reports.reduce((sum, cost) => sum + cost, 0) },
    }),
  };
  return {
    turn: end.state === "Failed" ? { ...base, ...end, failedAt: isoAt(startedAgo - minutes) } : { ...base, ...end },
    steers: steers.map(({ prompt, ago }, position) => ({
      steerId: `${turnId}_steer_${position}`,
      turnId,
      prompt,
      state: "Delivered",
      createdAt: at(ago),
    })),
    lines: lines.map(({ line }) => line),
    outcomes: lines.flatMap(({ outcome }) => (outcome === undefined ? [] : [outcome])),
    raw: lines.map(({ raw }) => raw),
  };
};

type SessionFields = {
  sessionId: string;
  state: Exclude<Session["state"], "Unrecognised" | "Unknown">;
  repo: string;
  ago: number;
  startedAgo: number;
} & Partial<
  Pick<
    Session,
    "name" | "title" | "origin" | "harness" | "harnessVersion" | "personaId" | "tags" | "spineItem" | "startedBy"
  >
>;

export const designed = (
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
      boxMemoryMib: 4096,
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
    upcoming: linesFrom(transcript.length * 1000 + 501, upcoming, (index) => -1 - index),
    details: { ...detailsOf(transcript), ...details },
  };
};

const detailsOf = (transcript: TurnTranscript[]): SessionDetails => {
  const started = transcript.filter(({ turn }) => turn.state !== "Offered");
  const ended = started.filter(({ turn }) => turn.state !== "Running");
  return {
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
    handovers: started
      .map(
        ({ turn }, index): CredentialHandover => ({
          credentialHandoverId: `chd_${turn.turnId}`,
          tenantId: TENANT_ID,
          sessionId: turn.sessionId,
          turnId: turn.turnId,
          hostId: "hst_placeholder01",
          boxId: turn.boxId,
          variableNames: index === 0 ? ["CLAUDE_CODE_OAUTH_TOKEN"] : ["CLAUDE_CODE_OAUTH_TOKEN", "NPM_TOKEN"],
          repositoryCredentialSource: "GitHubApp",
          createdAt: turn.createdAt,
        }),
      )
      .toReversed(),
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
        costs(420_000),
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
        steers: [{ prompt: "Put a resend button on each dead delivery too.", ago: 5 }],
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
      costs(420_000),
    ]),
    turn("ses_idle", 2, "Load the members after the page shows.", 26, 14, [
      calls("Edit", "src/pages/settings.tsx"),
      calls("Bash", "npm test -- settings"),
      calls("Bash", "npm run profile -- /settings"),
      says("The settings page now opens in 0.6 seconds. The members show up a moment later. I pushed the change."),
      costs(790_000),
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

const FAILED_ARCHIVED = designed(
  {
    sessionId: "ses_failed_archived",
    name: "quiet marten",
    state: "Archived",
    repo: "acme/web",
    ago: 90,
    startedAgo: 95,
  },
  [
    turn("ses_failed_archived", 1, "Write the notes for version 4 from the merged pull requests.", 95, 5, [], {
      end: {
        state: "Failed",
        reason: "NoFirstOutput",
        detail: `the agent gave no output within 5 minutes; check the model and the credential of the persona. The box's console during the turn: ${"[ OK ] Started a service of the box. ".repeat(24)}`,
      },
    }),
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
      costs(420_000),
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
      costs(420_000),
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
    costs((35 + index * 5) * 10_000),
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

const docsTurn = (index: number, guide: string): TurnTranscript =>
  turn("ses_waiting", index, `Fix the links in the ${guide} guide.`, 7 * HOUR - index * 60, 6, [
    says(`I followed every link in the ${guide} guide. The dead ones now point at the new pages.`),
    costs(420_000),
  ]);

const WAITING = designed(
  { sessionId: "ses_waiting", name: "patient heron", state: "Idle", repo: "acme/docs", ago: 2, startedAgo: 7 * HOUR },
  [
    docsTurn(1, "install"),
    docsTurn(2, "sign-in"),
    docsTurn(3, "billing"),
    docsTurn(4, "import"),
    docsTurn(5, "export"),
    docsTurn(6, "search"),
    turn("ses_waiting", 7, "Check the changelog too.", 5, 0, [], { end: { state: "Offered" } }),
    turn("ses_waiting", 8, "Now check the links in the archive too.", 2, 0, [], { end: { state: "Offered" } }),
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
        costs(420_000),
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
        costs(790_000),
      ],
      { sender: { kind: "Subscription", subscriptionId: "sub_1" } },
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
        costs(260_000),
      ],
      { sender: { kind: "Subscription", subscriptionId: "sub_1" } },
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
    turn(fields.sessionId, 1, prompt, fields.ago + 30, 30, [says(answer), costs(420_000)]),
  ]);

export const DESIGN_SESSIONS: DesignSession[] = [
  RUNNING,
  QUEUED,
  WAITING,
  IDLE,
  FOREMAN,
  TURN_FAILED,
  FAILED_ARCHIVED,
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
