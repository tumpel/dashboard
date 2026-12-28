import type {
  EventListener,
  MetricCatalog,
  MetricSeriesSet,
  PersonaSummary,
  Session,
  SessionStart,
  StartedSession,
  TumpelApi,
  TurnSummary,
} from "../api/port";
import { DEFAULT_BOX_MIB } from "../box-memory";
import { filterEntry, zoned } from "../metrics";
import { NOW, PERSONAS, problem } from "./harness";
import { METRIC_CATALOG, metricFakes } from "./metric-fixtures";
import { viewOf } from "./session-fixtures";
import { designApi } from "./session-page-fakes";
import { calls, costs, type DesignSession, designed, says, type TurnTranscript, turn } from "./session-page-fixtures";
import { personaSummary } from "./summaries";

type TurnBoxMemory = NonNullable<TurnSummary["boxMemory"]>;

const withMemory = (written: TurnTranscript, boxMemory: TurnBoxMemory): TurnTranscript => ({
  ...written,
  turn: Object.assign(written.turn, { boxMemory }),
});

const withNextBox = (design: DesignSession, boxMemoryMib: number): DesignSession => ({
  ...design,
  session: Object.assign(design.session, { boxMemoryMib }),
});

const HOUR = 60;

const boxRanOut = (boxMib: number): string =>
  `the box ran out of its ${boxMib} MiB of memory and the kernel killed node (Out of memory: Killed process 2207 (node) total-vm:5242880kB); give the session or its persona more boxMemoryMib, or have it run lighter builds`;

const outOfMemory = (detail: string) => ({
  end: { state: "Failed" as const, reason: "HarnessOutOfMemory" as const, detail },
});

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

const FULL = withNextBox(
  designed(
    { sessionId: "ses_full", name: "calm heron", state: "Idle", repo: "acme/payments-api", ago: 16, startedAgo: 70 },
    [
      withMemory(
        turn("ses_full", 1, "Which tests cover the refund flow?", 70, 5, [
          calls("Grep", "refund test"),
          says("Four files do. None of them covers a refund in parts."),
          costs(120_000),
        ]),
        { reservedMib: 4096, usedMib: 1420 },
      ),
      withMemory(
        turn("ses_full", 2, "Add that test and run the whole suite.", 40, 24, [
          calls("Edit", "test/refund.test.ts"),
          calls("Bash", "npm test"),
          says("The new test passes. The whole suite was killed twice, so I ran it in three parts. All parts pass."),
          costs(540_000),
        ]),
        { reservedMib: 4096, usedMib: 3939 },
      ),
    ],
  ),
  4096,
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
        outOfMemory(boxRanOut(3939)),
      ),
      { reservedMib: 4096, usedMib: 3939 },
    ),
  ]),
  4096,
);

const LIMITED_GROUP = withNextBox(
  designed({ sessionId: "ses_group", name: "keen magpie", state: "Idle", repo: "acme/web", ago: 9, startedAgo: 25 }, [
    withMemory(
      turn(
        "ses_group",
        1,
        "Start the test database in its container and load the big data set.",
        25,
        16,
        [
          calls("Bash", "docker compose up -d database"),
          says("The database is up. I'm loading the data set now."),
          calls("Bash", "npm run load -- --set big"),
        ],
        outOfMemory(
          "a group of processes in the box reached its own memory limit and the kernel killed postgres (Memory cgroup out of memory: Killed process 4121 (postgres) total-vm:1310720kB); raise the limit of that group or have it run lighter builds",
        ),
      ),
      { reservedMib: 4096, usedMib: 1200 },
    ),
  ]),
  4096,
);

const STOPPING = withNextBox(
  designed(
    {
      sessionId: "ses_stopping",
      name: "swift wren",
      state: "Stopping",
      personaId: "prs_writer",
      repo: "acme/docs",
      ago: 1,
      startedAgo: 45,
    },
    [
      withMemory(
        turn("ses_stopping", 1, "List the pages that still show the old logo.", 45, 6, [
          says("Eleven pages do. Nine of them share one header."),
          costs(90_000),
        ]),
        { reservedMib: 2048, usedMib: 640 },
      ),
      withMemory(
        turn(
          "ses_stopping",
          2,
          "Replace it everywhere, then build the whole site.",
          30,
          22,
          [calls("Edit", "src/header.tsx"), calls("Bash", "npm run build")],
          outOfMemory(boxRanOut(1990)),
        ),
        { reservedMib: 2048, usedMib: 1990 },
      ),
    ],
  ),
  4096,
);

const GROWN = withNextBox(
  designed(
    {
      sessionId: "ses_grown",
      name: "bold badger",
      state: "Idle",
      personaId: "prs_light",
      repo: "acme/web",
      ago: 14,
      startedAgo: 3 * HOUR,
    },
    [
      withMemory(
        turn(
          "ses_grown",
          1,
          "Run the browser tests of the checkout.",
          3 * HOUR,
          20,
          [calls("Bash", "npm run test:browser")],
          outOfMemory(boxRanOut(3939)),
        ),
        { reservedMib: 4096, usedMib: 3939 },
      ),
      withMemory(
        turn("ses_grown", 2, "Run the browser tests of the checkout.", 2 * HOUR, 35, [
          calls("Bash", "npm run test:browser"),
          says("All 212 tests pass."),
          costs(410_000),
        ]),
        { reservedMib: 8192, usedMib: 6900 },
      ),
      withMemory(
        turn("ses_grown", 3, "Write down which tests are slow.", 20, 6, [
          says("Three tests take more than a minute each. They're listed in the pull request."),
          costs(80_000),
        ]),
        { reservedMib: 8192, usedMib: 1260 },
      ),
    ],
  ),
  8192,
);

const REVIEW_ROUNDS: [string, number][] = [
  ["Read the review of the search page and list what must change.", 980],
  ["Fix the first two points.", 1720],
  ["Now the empty state.", 1510],
  ["Rename the filter as the review asks.", 1330],
  ["Run the tests of the search page.", 2640],
  ["Fix the test that fails.", 1890],
  ["Build the site and check the page on a phone.", 3120],
  ["The clear button is too small there. Fix it.", 1640],
  ["Answer the open comments.", 860],
  ["Take the changes of main into this branch.", 1980],
  ["Run the tests again.", 2590],
  ["Shorten the texts of the page.", 1210],
  ["Check that the pull request says what changed.", 790],
  ["Mark it ready for review.", 740],
];

const LONG = withNextBox(
  designed(
    { sessionId: "ses_long", name: "patient crane", state: "Idle", repo: "acme/web", ago: 6, startedAgo: 9 * HOUR },
    REVIEW_ROUNDS.map(([prompt, usedMib], index) =>
      withMemory(turn("ses_long", index + 1, prompt, 9 * HOUR - index * 41, 7, [says("Done."), costs(110_000)]), {
        reservedMib: 4096,
        usedMib,
      }),
    ) as [TurnTranscript, ...TurnTranscript[]],
  ),
  4096,
);

const PLANNING = withNextBox(
  designed(
    {
      sessionId: "ses_planning",
      name: "clever robin",
      state: "Idle",
      personaId: "prs_foreman",
      repo: "acme/payments-api",
      ago: 50,
      startedAgo: 4 * HOUR,
    },
    [
      withMemory(
        turn("ses_planning", 1, "Split the export work in small tasks.", 4 * HOUR, 11, [
          says("There are three tasks. The first one has no open questions."),
          costs(170_000),
        ]),
        { reservedMib: 2048, usedMib: 1180 },
      ),
      withMemory(
        turn("ses_planning", 2, "Write them on the issue.", 60, 4, [says("They're on the issue now."), costs(60_000)]),
        { reservedMib: 2048, usedMib: 760 },
      ),
    ],
  ),
  2048,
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
    {
      sessionId: "ses_queued",
      name: "bright finch",
      state: "Queued",
      repo: "acme/web",
      tags: ["crew:checkout"],
      ago: 4,
      startedAgo: 11,
    },
    [
      turn("ses_queued", 1, "Run the whole browser test suite and fix what fails.", 11, 0, [], {
        end: { state: "Offered" },
      }),
      turn("ses_queued", 2, "Then write down which tests are slow.", 4, 0, [], { end: { state: "Offered" } }),
    ],
  ),
  8192,
);

const TAKEN = withNextBox(
  designed({ sessionId: "ses_taken", name: "early lark", state: "Queued", repo: "acme/web", ago: 5, startedAgo: 5 }, [
    turn("ses_taken", 1, "Check every link on the help pages.", 5, 0, [], { end: { state: "Offered" } }),
  ]),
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

const DESIGNS = [
  STEADY,
  FULL,
  CHANGED,
  RAN_OUT,
  LIMITED_GROUP,
  STOPPING,
  GROWN,
  LONG,
  PLANNING,
  RUNNING,
  QUEUED,
  TAKEN,
];

interface MeasuredTurn {
  turn: TurnSummary;
  usedMib: number;
  dimensions: Record<string, string>;
}

const nameOf = (personaId: string): string =>
  PERSONA_MEMORY.find((persona) => persona.personaId === personaId)?.name ?? personaId;

const MEASURED: MeasuredTurn[] = DESIGNS.flatMap(({ session, transcript }) =>
  transcript.flatMap(({ turn }) => {
    const usedMib = turn.boxMemory?.usedMib;
    if (usedMib === undefined) return [];
    const { personaId, repository } = session;
    return [{ turn, usedMib, dimensions: { personaId, personaName: nameOf(personaId), repository, harness: HARNESS } }];
  }),
);

const measuredFor = (filter: readonly string[]): MeasuredTurn[] =>
  MEASURED.filter(({ dimensions }) =>
    filter.every((entry) => Object.entries(dimensions).some((pair) => filterEntry(...pair) === entry)),
  );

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
        values: [...new Set(MEASURED.map(({ dimensions }) => dimensions[dimension] ?? ""))].map((value) => ({
          value,
          seriesCount: 1,
        })),
      })),
    },
  ],
};

const DAY_MS = 24 * HOUR * 60_000;
const OFFSET_MINUTES = -new Date(NOW).getTimezoneOffset();

const memorySeries = (query: Parameters<TumpelApi["queryMetric"]>[1]): MetricSeriesSet => {
  const [dimension] = query.groupBy ?? [];
  const groups = Map.groupBy(measuredFor(query.filter ?? []), ({ dimensions }) =>
    dimension === undefined ? "" : (dimensions[dimension] ?? ""),
  );
  const days = Math.max(1, Math.round((Date.parse(query.to) - Date.parse(query.from)) / DAY_MS));
  const today = Date.parse(`${zoned(NOW, OFFSET_MINUTES).slice(0, 10)}T00:00:00${zoned(0, OFFSET_MINUTES).slice(-6)}`);
  return {
    metric: METRIC,
    unit: "MiB",
    bucket: "Day",
    series: [...groups].map(([value, group]) => {
      const used = group.map(({ usedMib }) => usedMib).sort((left, right) => left - right);
      const below = (share: number): number => used[Math.ceil(share * used.length) - 1] ?? 0;
      return {
        group: dimension === undefined ? {} : { [dimension]: value },
        points: Array.from({ length: days }, (_, index) => days - 1 - index).map((daysAgo) => {
          const share = daysAgo === 0 ? 1 : 0.7 + ((daysAgo * 7) % 5) / 25;
          return {
            bucketStart: zoned(today - daysAgo * DAY_MS, OFFSET_MINUTES),
            count: used.length + ((daysAgo * 3) % 4),
            sum: used.reduce((total, mib) => total + mib, 0) * share,
            min: (used[0] ?? 0) * share,
            max: below(1) * share,
            p50: below(0.5) * share,
            p90: below(0.9) * share,
            p99: below(1) * share,
          };
        }),
      };
    }),
  };
};

const memoryTurns: TumpelApi["metricTurns"] = async (_, query) => ({
  points: measuredFor(query.filter ?? [])
    .toSorted((left, right) =>
      query.order === "ValueDescending" ? right.usedMib - left.usedMib : left.turn.createdAt - right.turn.createdAt,
    )
    .map(({ turn: { turnId, sessionId, state, updatedAt }, usedMib, dimensions }) => ({
      turnId,
      sessionId,
      at: zoned(updatedAt, OFFSET_MINUTES),
      value: usedMib,
      dimensions: { ...dimensions, model: "claude-opus-5-6", outcome: state },
    })),
  cursor: "",
  finished: true,
});

const SAVING_FILES_MS = 4_000;
const BOOTING_MS = 4_000;
const ROOM_NOW_MIB = 4096;
const LARGEST_HOST_MIB = 54_272;

const eventOf = ({ sessionId, tenantId }: Session) => ({ sessionId, tenantId, eventId: 1, createdAt: NOW });

export const memoryApi = (): TumpelApi => {
  const metrics = metricFakes();
  const base = designApi(DESIGNS);
  let boxes = 0;
  let listener: EventListener | undefined;
  const started = async (
    { personaId, boxMemoryMib }: Pick<SessionStart, "personaId" | "boxMemoryMib">,
    prompt: string,
  ): Promise<StartedSession> => {
    const persona = personas().find((listed) => listed.personaId === personaId);
    const startMib = boxMemoryMib ?? persona?.boxMemoryMib ?? DEFAULT_BOX_MIB;
    const session = await base.getSession("ses_running");
    const [turn] = await base.listTurns("ses_running");
    if (turn === undefined) throw new Error("ses_running has no turn; add one to box-memory-fixtures.ts");
    const whole = Object.assign(await base.getTurn(turn.turnId), { prompt, boxMemory: { reservedMib: startMib } });
    return { session: Object.assign(session, { personaId, boxMemoryMib: startMib }), turn: whole };
  };
  const claimed = async (session: Session): Promise<void> => {
    const first = (await base.listTurns(session.sessionId)).at(-1);
    if (first === undefined) throw new Error(`${session.sessionId} has no turn; add one to box-memory-fixtures.ts`);
    const boxId = `box_${session.sessionId}`;
    Object.assign(first, { state: "Running", boxId, boxMemory: { reservedMib: session.boxMemoryMib } });
    Object.assign(session, { state: "Running", boxId });
    listener?.onEvent({ ...eventOf(session), event: "TurnStarted", turnId: first.turnId });
  };
  const api: TumpelApi = {
    ...base,
    followEvents: (events) => {
      listener = events;
      return base.followEvents(events);
    },
    getSession: async (sessionId) => structuredClone(await base.getSession(sessionId)),
    listTurns: async (sessionId, after) => structuredClone(await base.listTurns(sessionId, after)),
    startSession: (body) => started(body, body.prompt),
    startSessionFromIssue: async ({ owner, name, issueNumber, ...body }) => {
      const issue = (await base.listIssues({ owner, name })).find((listed) => listed.issueNumber === issueNumber);
      if (issue === undefined) throw new Error(`No story issue ${issueNumber}; add it to session-fixtures.ts`);
      const begun = await started(body, `Work on issue ${issueNumber}: ${issue.title}`);
      const { title, htmlUrl } = issue;
      return { ...begun, issue: { sessionId: begun.session.sessionId, issueNumber, title, htmlUrl, branch: "main" } };
    },
    listPersonas: async () => personas(),
    metricCatalog: async () => MEMORY_CATALOG,
    queryMetric: (metric, query) =>
      metric === METRIC ? Promise.resolve(memorySeries(query)) : metrics.queryMetric(metric, query),
    metricTurns: (metric, query) => (metric === METRIC ? memoryTurns(metric, query) : base.metricTurns(metric, query)),
    stopSession: async (sessionId) => {
      const session = Object.assign(await base.getSession(sessionId), { state: "Stopping" as const });
      setTimeout(() => {
        Object.assign(session, { state: "Stopped" });
        listener?.onEvent({ ...eventOf(session), event: "SessionStopped" });
      }, SAVING_FILES_MS);
      return { ...session };
    },
    sendTurn: async (sessionId, prompt) => {
      const session = await base.getSession(sessionId);
      const turns = session.state === "Stopped" ? [] : await base.listTurns(sessionId);
      const kept = turns.find(({ boxMemory }) => boxMemory !== undefined);
      const boxMemory: TurnBoxMemory = { reservedMib: kept?.boxMemory?.reservedMib ?? session.boxMemoryMib };
      if (kept === undefined) boxes += 1;
      const boxId = kept?.boxId ?? `box_${sessionId}_${boxes}`;
      Object.assign(session, { boxId });
      return Object.assign(await base.sendTurn(sessionId, prompt), { boxMemory, boxId });
    },
    patchSession: async (sessionId, { boxMemoryMib }) => {
      const session = await base.getSession(sessionId);
      if (session.state === "Queued" && boxMemoryMib > LARGEST_HOST_MIB)
        throw problem(
          409,
          "NoHostAvailable",
          "No host can take the session",
          `its box would need ${boxMemoryMib} MiB of memory, and the largest host gives its boxes ${LARGEST_HOST_MIB} MiB together`,
          `Enter a smaller number, or enrol a larger host. The session still waits with ${session.boxMemoryMib} MiB`,
        );
      if (sessionId === TAKEN.session.sessionId && session.state === "Queued") await claimed(session);
      const changed = Object.assign(session, { boxMemoryMib });
      if (session.state === "Queued" && boxMemoryMib <= ROOM_NOW_MIB) {
        Object.assign(session, { state: "Starting" });
        setTimeout(() => void claimed(session), BOOTING_MS);
      }
      return structuredClone(changed);
    },
  };
  return { ...api, getSessionView: viewOf(api) };
};
