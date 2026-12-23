import type {
  MetricCatalog,
  MetricSeriesSet,
  PersonaSummary,
  SessionSummary,
  StartedSession,
  TumpelApi,
  TurnSummary,
} from "../api/port";
import { filterEntry, zoned } from "../metrics";
import { NOW, PERSONAS, problem } from "./harness";
import { METRIC_CATALOG, metricFakes } from "./metric-fixtures";
import { designApi } from "./session-page-fakes";
import { calls, costs, type DesignSession, designed, says, type TurnTranscript, turn } from "./session-page-fixtures";
import { personaSummary } from "./summaries";

export interface TurnBoxMemory {
  reservedMib: number;
  usedMib?: number;
}

export type MemoryTurn = TurnSummary & { boxMemory?: TurnBoxMemory };
export type MemorySession = SessionSummary & { boxMemoryMib?: number };

export const MIN_BOX_MIB = 512;
export const MAX_BOX_MIB = 65_536;
export const DEFAULT_BOX_MIB = 2048;

const withMemory = (written: TurnTranscript, boxMemory: TurnBoxMemory): TurnTranscript => ({
  ...written,
  turn: Object.assign(written.turn, { boxMemory }),
});

const withNextBox = (design: DesignSession, boxMemoryMib: number): DesignSession => ({
  ...design,
  session: Object.assign(design.session, { boxMemoryMib }),
});

const HOUR = 60;

const STEADY = withNextBox(
  designed(
    {
      sessionId: "ses_steady",
      name: "steady falcon",
      state: "Idle",
      repo: "acme/payments-api",
      ago: 3,
      startedAgo: 6 * HOUR,
    },
    [
      withMemory(
        turn("ses_steady", 1, "Find out why the nightly export is slow.", 6 * HOUR, 12, [
          says("The export reads every payment twice. I'll join the two queries."),
          costs(310_000),
        ]),
        { reservedMib: 4096, usedMib: 1840 },
      ),
      withMemory(
        turn("ses_steady", 2, "Do that, and add a test with a big export.", 5 * HOUR, 24, [
          calls("Edit", "src/export/query.ts"),
          calls("Bash", "npm test -- export"),
          says("The export now takes 40 seconds instead of 11 minutes."),
          costs(620_000),
        ]),
        { reservedMib: 4096, usedMib: 3790 },
      ),
      withMemory(
        turn("ses_steady", 3, "Update the runbook.", 90, 6, [
          calls("Edit", "docs/export.md"),
          says("The runbook now says how to start an export by hand."),
          costs(140_000),
        ]),
        { reservedMib: 4096 },
      ),
      withMemory(
        turn("ses_steady", 4, "Open one pull request for all of it.", 12, 9, [
          calls("Bash", "gh pr create --fill"),
          says("The pull request is open and its checks pass."),
          costs(260_000),
        ]),
        { reservedMib: 4096, usedMib: 2710 },
      ),
    ],
  ),
  4096,
);

const CHANGED = withNextBox(
  designed(
    { sessionId: "ses_changed", name: "wise owl", state: "Idle", repo: "acme/web", ago: 4, startedAgo: 2 * HOUR },
    [
      withMemory(
        turn("ses_changed", 1, "Move the checkout page to the new form fields.", 2 * HOUR, 31, [
          calls("Edit", "src/pages/checkout.tsx"),
          says("The checkout page uses the new fields. Its tests pass."),
          costs(480_000),
        ]),
        { reservedMib: 4096, usedMib: 2950 },
      ),
      withMemory(
        turn("ses_changed", 2, "Build the whole site and check the bundle size.", 20, 16, [
          calls("Bash", "npm run build"),
          says("The build passes. The bundle is 12 KB smaller. The build used almost all memory of the box."),
          costs(390_000),
        ]),
        { reservedMib: 4096, usedMib: 3880 },
      ),
    ],
  ),
  6144,
);

const RAN_OUT = withNextBox(
  designed({ sessionId: "ses_ranout", name: "brave otter", state: "Idle", repo: "acme/web", ago: 7, startedAgo: 80 }, [
    withMemory(
      turn("ses_ranout", 1, "Why does the type check take so long?", 80, 14, [
        says("One generated file has 90 000 lines, and every page imports it."),
        costs(350_000),
      ]),
      { reservedMib: 4096, usedMib: 2310 },
    ),
    withMemory(
      turn(
        "ses_ranout",
        2,
        "Split that file, then run the type check, the build and the tests.",
        31,
        24,
        [
          calls("Write", "scripts/split-types.ts"),
          says("The file is split in 14 parts. I'm running the type check, the build and the tests together."),
          calls("Bash", "npm run typecheck & npm run build & npm test"),
        ],
        {
          end: {
            state: "Failed",
            reason: "HarnessOutOfMemory",
            detail: "the box ran out of its 4096 MiB of memory and the kernel killed node",
          },
        },
      ),
      { reservedMib: 4096, usedMib: 3994 },
    ),
  ]),
  4096,
);

const RUNNING = withNextBox(
  designed(
    { sessionId: "ses_running", name: "quiet heron", state: "Running", repo: "acme/docs", ago: 0, startedAgo: 6 },
    [
      withMemory(
        turn("ses_running", 1, "Build the site and check it on a phone.", 6, 6, [calls("Bash", "npm run build")], {
          end: { state: "Running" },
        }),
        { reservedMib: 2048 },
      ),
    ],
  ),
  2048,
);

const QUEUED = withNextBox(
  designed(
    { sessionId: "ses_queued", name: "bright finch", state: "Queued", repo: "acme/web", ago: 4, startedAgo: 4 },
    [
      turn("ses_queued", 1, "Run the whole browser test suite and fix what fails.", 4, 0, [], {
        end: { state: "Offered" },
      }),
    ],
  ),
  8192,
);

const PERSONA_MEMORY = [
  { personaId: "prs_builder", name: "Builder", boxMemoryMib: 4096 },
  { personaId: "prs_foreman", name: "Foreman", boxMemoryMib: 2048 },
  { personaId: "prs_writer", name: "Writer", boxMemoryMib: 4096 },
  { personaId: "prs_light", name: "Light builder" },
];

const personas = (): PersonaSummary[] =>
  PERSONA_MEMORY.flatMap((fields) =>
    PERSONAS.slice(0, 1).map((persona) => ({ ...personaSummary(persona), ...fields })),
  );

const METRIC = "turn.memory.used";
const HARNESS = "ClaudeCode";

interface Use {
  personaId: string;
  repository: string;
  turnsADay: number;
  p90: number;
  max: number;
}

const USES: Use[] = [
  { personaId: "prs_builder", repository: "https://github.com/acme/web", turnsADay: 9, p90: 3310, max: 3994 },
  { personaId: "prs_builder", repository: "https://github.com/acme/payments-api", turnsADay: 6, p90: 2640, max: 3120 },
  { personaId: "prs_foreman", repository: "https://github.com/acme/payments-api", turnsADay: 5, p90: 910, max: 1180 },
  { personaId: "prs_writer", repository: "https://github.com/acme/docs", turnsADay: 4, p90: 780, max: 1050 },
  { personaId: "prs_light", repository: "https://github.com/acme/docs", turnsADay: 7, p90: 1020, max: 1390 },
  { personaId: "prs_light", repository: "https://github.com/acme/web", turnsADay: 3, p90: 1240, max: 1460 },
];

const nameOf = (personaId: string): string =>
  PERSONA_MEMORY.find((persona) => persona.personaId === personaId)?.name ?? personaId;

const dimensionsOf = ({ personaId, repository }: Use): Record<string, string> => ({
  personaId,
  personaName: nameOf(personaId),
  repository,
  harness: HARNESS,
});

const usesMatching = (filter: readonly string[]): Use[] =>
  USES.filter((use) => {
    const dimensions = dimensionsOf(use);
    return filter.every((entry) => Object.entries(dimensions).some((pair) => filterEntry(...pair) === entry));
  });

const MEMORY_CATALOG: MetricCatalog = {
  metrics: [
    ...METRIC_CATALOG.metrics,
    {
      metric: METRIC,
      unit: "MiB",
      kind: "Turn",
      description: "The most memory in use in the box of a turn.",
      facets: ["personaId", "personaName", "repository", "harness"].map((dimension) => ({
        dimension,
        values: [...new Set(USES.map((use) => dimensionsOf(use)[dimension] ?? ""))].map((value) => ({
          value,
          seriesCount: 1,
        })),
      })),
    },
  ],
};

const DAY_MS = 24 * HOUR * 60_000;
const HEAVIEST_DAY = 2;
const OFFSET_MINUTES = 60;

const memorySeries = (query: Parameters<TumpelApi["queryMetric"]>[1]): MetricSeriesSet => {
  const [dimension] = query.groupBy ?? [];
  const uses = usesMatching(query.filter ?? []);
  const groups = Map.groupBy(uses, (use) => (dimension === undefined ? "" : (dimensionsOf(use)[dimension] ?? "")));
  const days = Math.max(1, Math.round((Date.parse(query.to) - Date.parse(query.from)) / DAY_MS));
  const today = Date.parse(`${zoned(NOW, OFFSET_MINUTES).slice(0, 10)}T00:00:00+01:00`);
  return {
    metric: METRIC,
    unit: "MiB",
    bucket: "Day",
    series: [...groups].map(([value, group]) => ({
      group: dimension === undefined ? {} : { [dimension]: value },
      points: Array.from({ length: days }, (_, index) => days - 1 - index).map((daysAgo) => {
        const share = daysAgo === Math.min(HEAVIEST_DAY, days - 1) ? 1 : 0.8 + ((daysAgo * 7) % 5) / 40;
        const count = group.reduce((total, use) => total + use.turnsADay, 0);
        const max = Math.max(...group.map((use) => use.max)) * share;
        const p90 = Math.max(...group.map((use) => use.p90)) * share;
        return {
          bucketStart: zoned(today - daysAgo * DAY_MS, OFFSET_MINUTES),
          count,
          sum: p90 * 0.7 * count,
          min: p90 * 0.4,
          max,
          p50: p90 * 0.7,
          p90,
          p99: max,
        };
      }),
    })),
  };
};

const memoryTurns: TumpelApi["metricTurns"] = async (_, query) => ({
  points: usesMatching(query.filter ?? []).flatMap((use, row) =>
    [1, 0.72, 0.64, 0.55].map((share, index) => ({
      turnId: `trn_memory_${row + 1}_${index + 1}`,
      sessionId: "ses_changed",
      at: zoned(Date.parse(query.from) + (9 + row + index * 2) * HOUR * 60_000, OFFSET_MINUTES),
      value: use.max * share,
      dimensions: { ...dimensionsOf(use), model: "claude-opus-5-6", outcome: "Completed" },
    })),
  ),
  cursor: "",
  finished: true,
});

export interface MemoryApi extends TumpelApi {
  startWith: (boxMemoryMib: number) => void;
  patchSession: (sessionId: string, patch: { boxMemoryMib: number }) => Promise<MemorySession>;
}

export const memoryApi = (): MemoryApi => {
  const metrics = metricFakes();
  const base = designApi([STEADY, CHANGED, RAN_OUT, RUNNING, QUEUED]);
  const read = async (sessionId: string): Promise<MemorySession> => base.getSession(sessionId);
  let boxes = 0;
  let startMib = DEFAULT_BOX_MIB;
  const started = async ({ personaId, prompt }: { personaId: string; prompt: string }): Promise<StartedSession> => {
    const session = await base.getSession("ses_running");
    const [turn] = await base.listTurns("ses_running");
    if (turn === undefined) throw new Error("ses_running has no turn; add one to box-memory-fixtures.ts");
    const whole = Object.assign(await base.getTurn(turn.turnId), { prompt, boxMemory: { reservedMib: startMib } });
    return { session: Object.assign(session, { personaId, boxMemoryMib: startMib }), turn: whole };
  };
  return {
    ...base,
    startWith: (boxMemoryMib) => {
      startMib = boxMemoryMib;
    },
    startSession: started,
    startSessionFromIssue: async ({ personaId, owner, name, issueNumber }) => {
      const issue = (await base.listIssues({ owner, name })).find((listed) => listed.issueNumber === issueNumber);
      if (issue === undefined) throw new Error(`No story issue ${issueNumber}; add it to session-fixtures.ts`);
      const begun = await started({ personaId, prompt: `Work on issue ${issueNumber}: ${issue.title}` });
      const { title, htmlUrl } = issue;
      return { ...begun, issue: { sessionId: begun.session.sessionId, issueNumber, title, htmlUrl, branch: "main" } };
    },
    listPersonas: async () => personas(),
    metricCatalog: async () => MEMORY_CATALOG,
    queryMetric: (metric, query) =>
      metric === METRIC ? Promise.resolve(memorySeries(query)) : metrics.queryMetric(metric, query),
    metricTurns: (metric, query) => (metric === METRIC ? memoryTurns(metric, query) : base.metricTurns(metric, query)),
    stopSession: async (sessionId) => Object.assign(await base.getSession(sessionId), { state: "Stopped" as const }),
    sendTurn: async (sessionId, prompt) => {
      const session = await read(sessionId);
      const kept = session.state === "Stopped" ? undefined : (await base.listTurns(sessionId)).find(memoryOf);
      const boxMemory: TurnBoxMemory = {
        reservedMib: (kept === undefined ? session.boxMemoryMib : memoryOf(kept)?.reservedMib) ?? DEFAULT_BOX_MIB,
      };
      if (kept === undefined) boxes += 1;
      const boxId = kept?.boxId ?? `box_${sessionId}_${boxes}`;
      Object.assign(session, { boxId });
      return Object.assign(await base.sendTurn(sessionId, prompt), { boxMemory, boxId });
    },
    patchSession: async (sessionId, patch) => {
      const session = await read(sessionId);
      if (session.state === "Queued")
        throw problem(
          409,
          "Conflict",
          "This session has no box yet",
          "It still waits for a host",
          "Start it again with the right memory, then archive this one",
        );
      return { ...Object.assign(session, patch) };
    },
  };
};

export const memoryOf = (turn: MemoryTurn): TurnBoxMemory | undefined => turn.boxMemory;
