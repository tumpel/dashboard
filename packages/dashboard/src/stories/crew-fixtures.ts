import type {
  Arbiter,
  Crew,
  Session,
  SessionSummary,
  Subscription,
  SubscriptionSummary,
  TumpelApi,
  WorkReport,
  WorkTask,
} from "../api/port";
import { failureLabel } from "../turn-failure";
import { fakeApi, NOW, PERSONAS, problem, SESSIONS, TENANT_ID } from "./harness";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const inTime = (milliseconds: number): string => new Date(NOW + milliseconds).toISOString();

const [PERSONA] = PERSONAS;
const [SESSION] = SESSIONS;
if (PERSONA === undefined || SESSION === undefined) throw new Error("The crew stories need a persona and a session");

const SHOP = "owner/shop";
const DOCS = "owner/shop-docs";
const STOCK = "owner/stock-api";
const issue = (number: number, repo = SHOP): string => `https://github.com/${repo}/issues/${number}`;
const pull = (number: number, repo = SHOP): string => `https://github.com/${repo}/pull/${number}`;

const CREW_PERSONAS = Object.entries({
  prs_foreman: "Foreman",
  prs_builder: "Builder",
  prs_reviewer: "Reviewer",
  prs_writer: "Writer",
}).map(([personaId, name]) => ({ ...PERSONA, personaId, name, files: [] }));

const arbiter = (arbiterId: string, name: string): Arbiter => ({
  arbiterId,
  tenantId: TENANT_ID,
  name,
  provider: "OpenRouter",
  model: "placeholder-model",
  secretSetId: "sst_placeholder01",
  createdAt: NOW - 30 * DAY,
  updatedAt: NOW - 30 * DAY,
});

const ARBITERS = [arbiter("arb_judge", "Judge"), arbiter("arb_cost", "Lowest cost")];

const BUILDER = {
  personaId: "prs_builder",
  model: "placeholder-large",
  description: "Writes the change and its tests.",
};
const REVIEWER = { personaId: "prs_reviewer", description: "Reviews each pull request before it merges." };
const WRITER = { personaId: "prs_writer", description: "Writes the guides and the release notes." };

const crew = (crewId: string, name: string, members: Crew["members"], picker: Crew["picker"], age: number): Crew => ({
  crewId,
  tenantId: TENANT_ID,
  name,
  foremanPersonaId: "prs_foreman",
  members,
  picker,
  createdAt: NOW - age,
  updatedAt: NOW - age,
});

const CREWS: Crew[] = [
  crew("crw_shop", "Shop crew", [BUILDER, REVIEWER, WRITER], { kind: "Arbiter", arbiterId: "arb_judge" }, 40 * DAY),
  crew("crw_docs", "Docs crew", [WRITER, REVIEWER], { kind: "Foreman" }, 30 * DAY),
  crew(
    "crw_support",
    "Support tools and follow-up of incidents crew",
    [BUILDER, REVIEWER],
    { kind: "Arbiter", arbiterId: "arb_cost" },
    20 * DAY,
  ),
  crew("crw_deps", "Dependency crew", [BUILDER], { kind: "Foreman" }, 6 * DAY),
];

const RELEASE_PLAN = `You lead the release of version 4 of the shop.

1. List the open issues of the release and put them in order.
2. Give each issue to a builder session with its own branch. Never start more than three at the same time.
3. Send each pull request to the reviewer. Merge it when the review and the checks pass.
4. Move the dates to the new library before the reports, because the reports depend on them.
5. When a builder fails twice on the same thing, stop it and look at the log yourself.
6. Have the release notes written from the merged pull requests, in plain words a shop owner understands.
7. Publish version 4 to the test shop first. Leave it there for one hour.
8. Publish it to everyone, then watch the errors for one hour.

Ask before you change a price, a payment or anything a customer can lose money on.

An event of your crew woke you. Look at what changed, do the next step, report your tasks and end your turn.`;

const PAID_QUESTION =
  "I found 17 orders that were paid twice, for 1,204 euro in total. Do I pay all of them back now, or do you want to see the list first?";

const task = (state: WorkTask["state"], title: string, note?: string, url?: string): WorkTask => ({
  title,
  state,
  ...(note !== undefined && { note }),
  ...(url !== undefined && { url }),
});

const workOf = (
  subscriptionId: string,
  sessionId: string,
  goal: string,
  prompt: string,
  crewTag: string,
  startedAgo: number,
  endsIn: number,
  spineItem?: string,
  crewId = "crw_shop",
) => ({
  subscriptionId,
  tenantId: TENANT_ID,
  sessionId,
  crewId,
  goal,
  prompt,
  events: ["TurnCompleted" as const, "QuestionAsked" as const],
  crewTags: [crewTag],
  ...(spineItem !== undefined && { spineItem }),
  expiresAt: inTime(endsIn),
  cursorEventId: 0,
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  createdAt: NOW - startedAgo,
  updatedAt: NOW - 3 * MINUTE,
});

const reported = (work: Subscription, age: number, title: string, tasks: WorkTask[]): Subscription => ({
  ...work,
  report: { title, tasks, reportedAt: inTime(-age) },
});

const WORK: Subscription[] = [
  reported(
    {
      ...workOf(
        "sub_paid",
        "ses_foreman_paid",
        "Nobody has paid twice for one order, and it can't happen again.",
        "Find every order that was paid twice, pay it back and stop it from happening again. Ask before you pay anything back.",
        "crew:paid-twice",
        9 * HOUR,
        DAY,
        "https://tracker.example.com/items/2291",
      ),
      state: "Paused",
      reason: { kind: "ByRequest", message: PAID_QUESTION },
      pausedAt: inTime(-35 * MINUTE),
    },
    35 * MINUTE,
    "Orders that were paid twice",
    [
      task("Done", "Find the orders that were paid twice", "17 orders, 1,204 euro"),
      task("Blocked", "Pay the customers back", "Waits for your answer"),
      task("Open", "Refuse a second payment for the same order"),
    ],
  ),
  reported(
    {
      ...workOf(
        "sub_release",
        "ses_foreman_release",
        "Version 4 of the shop is live: every issue of the release is closed, all checks pass, the notes are published and the first hour after the release shows no new errors.",
        RELEASE_PLAN,
        "crew:release-4",
        27 * HOUR,
        2 * DAY,
        issue(380),
      ),
      state: "Active",
    },
    4 * MINUTE,
    "Release version 4 of the shop",
    [
      task("Done", "Remember the basket for thirty days", undefined, pull(409)),
      task("Done", "Let a shop owner choose the order of products", undefined, pull(405)),
      task("Done", "Ask for the phone number only when the carrier needs it", undefined, pull(401)),
      task("Open", "Move every date to the new date library", "Half of the packages are done", pull(412)),
      task(
        "Blocked",
        "Load the product list in pages",
        "The search index takes 41 minutes to build, longer than a turn. I split it in two.",
        pull(415),
      ),
      task("Open", "Round the tax per order, not per product", "In review", pull(418)),
      task("Open", "Write the notes for version 4", "Written. Asks if shop owners get them by mail."),
    ],
  ),
  {
    ...workOf(
      "sub_sizes",
      "ses_foreman_sizes",
      "At most one in twenty orders comes back because the size was wrong. Today it is one in nine.\n\nThe size table is the same as the one of the brand, it stands next to the size choice, and a customer who ordered before sees which size fitted.",
      "1. Compare our size tables with the ones of each brand.\n2. Show the table next to the size choice.",
      "crew:sizes",
      5 * HOUR,
      4 * DAY,
      "https://tracker.example.com/items/2304",
    ),
    state: "Active",
  },
  reported(
    {
      ...workOf(
        "sub_speed",
        "ses_foreman_speed",
        "Every page loads within a second on a slow phone.",
        "Measure, then fix the slowest page first.",
        "crew:speed",
        3 * DAY,
        DAY,
        issue(366),
      ),
      state: "Active",
    },
    50 * MINUTE,
    "Every page loads within a second",
    [
      task("Done", "Home page", "0.8 s", pull(388)),
      task("Done", "Product page", "0.9 s", pull(390)),
      task("Done", "Basket", "0.6 s", pull(393)),
      task("Done", "Checkout", "0.9 s", pull(396)),
      task("Open", "Order history", "2.4 s"),
      task("Open", "Search", "1.7 s, waits for the new index"),
    ],
  ),
  {
    ...workOf(
      "sub_search",
      "ses_foreman_search",
      "A customer who types a small mistake still finds the product.",
      "Read how the search works, then propose a change.",
      "crew:search",
      2 * HOUR,
      2 * DAY,
      issue(371),
    ),
    state: "Active",
  },
  {
    ...workOf(
      "sub_guides",
      "ses_foreman_guides",
      "Every guide matches the new settings pages, with a fresh picture for each step. A reader who follows a guide never lands on a page that no longer exists.",
      "1. List the guides that show a settings page.\n2. Give each guide to a writer session.",
      "crew:guides",
      2 * DAY,
      3 * DAY,
      issue(57, DOCS),
      "crw_docs",
    ),
    state: "Paused",
    reason: { kind: "CrewFailing" },
    pausedAt: inTime(-3 * HOUR),
  },
  reported(
    {
      ...workOf(
        "sub_alerts",
        "ses_foreman_alerts",
        "Every alert names the page that fixes it.",
        "Go through the alerts one by one.",
        "crew:alerts",
        9 * HOUR,
        DAY,
        issue(30, STOCK),
        "crw_support",
      ),
      state: "Active",
    },
    7 * MINUTE,
    "Every alert says how to fix it",
    Array.from({ length: 12 }, (_, index) => task(index < 9 ? "Done" : "Open", `Alert ${index + 1}`)),
  ),
  reported(
    {
      ...workOf(
        "sub_phone",
        "ses_foreman_phone",
        "A customer can pay with a phone in the shop app.",
        "Build it behind a switch, then turn it on.",
        "crew:phone",
        14 * DAY,
        -9 * DAY,
        issue(341),
      ),
      state: "Ended",
      reason: "GoalMet",
      endedAt: inTime(-9 * DAY),
    },
    9 * DAY,
    "Pay with a phone in the shop app",
    [
      task("Done", "Add the button", undefined, pull(344)),
      task("Done", "Handle a refused payment", undefined, pull(347)),
      task("Done", "Turn it on for everyone", undefined, pull(352)),
    ],
  ),
  {
    ...workOf(
      "sub_mail",
      "ses_foreman_phone",
      "Every mail to a customer has one clear button.",
      "List the mails, then fix them one by one.",
      "crew:mail",
      30 * DAY,
      -20 * DAY,
      issue(322),
    ),
    state: "Ended",
    reason: "Expired",
    endedAt: inTime(-20 * DAY),
  },
];

type FixtureSession = Session & { tags: string[] };

const session = ({
  sessionId,
  title,
  name,
  state,
  age,
  tags = [],
  repository = `https://github.com/${SHOP}`,
  failedReason,
}: {
  sessionId: string;
  title?: string;
  name: string;
  state: "Queued" | "Running" | "Idle" | "Suspended" | "Stopped" | "Failed" | "Archived";
  age: number;
  tags?: string[];
  repository?: string;
  failedReason?: "TurnTimedOut" | "HarnessOutOfMemory" | "Cancelled";
}): FixtureSession => ({
  ...SESSION,
  sessionId,
  title,
  name,
  state,
  tags,
  repository,
  spineItem: undefined,
  updatedAt: NOW - age,
  lastTurnState: failedReason === undefined ? "Completed" : "Failed",
  lastTurn:
    failedReason === undefined
      ? SESSION.lastTurn
      : {
          turnId: `trn_${sessionId}`,
          tenantId: TENANT_ID,
          sessionId,
          boxId: SESSION.lastTurn.boxId,
          prompt: title ?? name,
          lineCount: 12,
          createdAt: NOW - age - 5 * MINUTE,
          updatedAt: NOW - age,
          state: "Failed",
          reason: failedReason,
          detail: failedReason === "HarnessOutOfMemory" ? "The box ran out of memory." : "The turn hit its time limit.",
          failedAt: inTime(-age),
        },
});

const ALL_SESSIONS: FixtureSession[] = [
  session({
    sessionId: "ses_foreman_paid",
    title: "Orders that were paid twice",
    name: "Calm Compass",
    state: "Suspended",
    age: 35 * MINUTE,
  }),
  session({
    sessionId: "ses_foreman_release",
    title: "Release version 4 of the shop",
    name: "Steady Harbor",
    state: "Idle",
    age: 4 * MINUTE,
  }),
  session({
    sessionId: "ses_foreman_sizes",
    title: "Compare size tables with brands",
    name: "Clear Cedar",
    state: "Idle",
    age: 18 * MINUTE,
  }),
  session({
    sessionId: "ses_foreman_speed",
    title: "Every page loads within a second",
    name: "Swift Meadow",
    state: "Idle",
    age: 50 * MINUTE,
  }),
  session({
    sessionId: "ses_foreman_search",
    title: "Search tolerance for typos",
    name: "Bright Pebble",
    state: "Idle",
    age: 2 * HOUR,
  }),
  session({
    sessionId: "ses_foreman_guides",
    title: "Update the guides for the new settings",
    name: "Quiet Lantern",
    state: "Suspended",
    age: 3 * HOUR,
    repository: `https://github.com/${DOCS}`,
  }),
  session({
    sessionId: "ses_foreman_alerts",
    title: "Every alert says how to fix it",
    name: "Bold Beacon",
    state: "Running",
    age: 2 * MINUTE,
    repository: `https://github.com/${STOCK}`,
  }),
  session({
    sessionId: "ses_foreman_phone",
    title: "Pay with a phone in the shop app",
    name: "Warm Spruce",
    state: "Archived",
    age: 9 * DAY,
  }),
  session({
    sessionId: "ses_dates",
    title: "Move every date to the new date library",
    name: "Brave Lantern",
    state: "Running",
    age: 0,
    tags: ["crew:release-4"],
  }),
  session({
    sessionId: "ses_tax",
    title: "Round the tax per order, not per product",
    name: "Calm Violin",
    state: "Running",
    age: 9 * MINUTE,
    tags: ["crew:release-4"],
  }),
  session({
    sessionId: "ses_pages",
    title: "Load the product list in pages",
    name: "Gentle Anvil",
    state: "Idle",
    age: 13 * MINUTE,
    tags: ["crew:release-4"],
    failedReason: "TurnTimedOut",
  }),
  session({
    sessionId: "ses_notes",
    title: "Write the notes for version 4",
    name: "Honest Maple",
    state: "Idle",
    age: 14 * MINUTE,
    tags: ["crew:release-4"],
    repository: `https://github.com/${DOCS}`,
  }),
  session({
    sessionId: "ses_basket",
    title: "Remember the basket for thirty days",
    name: "Early Cedar",
    state: "Archived",
    age: 5 * HOUR,
    tags: ["crew:release-4"],
  }),
  session({
    sessionId: "ses_twice",
    title: "Find the orders that were paid twice",
    name: "Clever Raven",
    state: "Suspended",
    age: 42 * MINUTE,
    tags: ["crew:paid-twice"],
  }),
  session({
    sessionId: "ses_sizes",
    title: "Compare the size table with the one of each brand",
    name: "Rapid Willow",
    state: "Running",
    age: 2 * MINUTE,
    tags: ["crew:sizes"],
  }),
  session({
    sessionId: "ses_sizes_b",
    title: "Show the size table next to the size choice",
    name: "Proud Marble",
    state: "Idle",
    age: 20 * MINUTE,
    tags: ["crew:sizes"],
  }),
  session({
    sessionId: "ses_guide_a",
    title: "Update the guide for taxes",
    name: "Vivid Acorn",
    state: "Idle",
    age: 3 * HOUR,
    tags: ["crew:guides"],
    repository: `https://github.com/${DOCS}`,
    failedReason: "HarnessOutOfMemory",
  }),
  session({
    sessionId: "ses_guide_b",
    title: "Update the guide for shipping",
    name: "Noble Quartz",
    state: "Idle",
    age: 4 * HOUR,
    tags: ["crew:guides"],
    repository: `https://github.com/${DOCS}`,
  }),
];

const ASKED = {
  event: "QuestionAsked" as const,
  eventId: 7100,
  tenantId: TENANT_ID,
  createdAt: NOW - 35 * MINUTE,
  subscriptionId: "sub_paid",
  sessionId: "ses_foreman_paid",
  question: PAID_QUESTION,
};

const progressOf = (report: WorkReport | undefined): SubscriptionSummary["progress"] => {
  if (report === undefined) return undefined;
  const count = (state: WorkTask["state"]) => report.tasks.filter((item) => item.state === state).length;
  return {
    title: report.title,
    reportedAt: report.reportedAt,
    total: report.tasks.length,
    done: count("Done"),
    blocked: count("Blocked"),
  };
};

const summaryOf = ({ report, ...work }: Subscription): SubscriptionSummary => {
  const progress = progressOf(report);
  return progress === undefined ? work : { ...work, progress };
};

export const answeredTurns: TumpelApi["listOlderTurns"] = async (sessionId) => {
  const at = NOW - 2 * MINUTE;
  const sender = { kind: "Person" as const, principalId: "prn_placeholder01" };
  return {
    items: [{ ...SESSION.lastTurn, turnId: "trn_answer", sessionId, sender, createdAt: at, updatedAt: at }],
    nextCursor: null,
  };
};

const askingTurns: TumpelApi["listOlderTurns"] = async (sessionId) => {
  if (sessionId !== ASKED.sessionId) return { items: [], nextCursor: null };
  return {
    items: [
      {
        ...SESSION.lastTurn,
        turnId: "trn_asking",
        sessionId,
        createdAt: NOW - 40 * MINUTE,
        updatedAt: NOW - 35 * MINUTE,
      },
    ],
    nextCursor: null,
  };
};

export const crewApi = ({
  withReports = true,
  overrides = {},
}: {
  withReports?: boolean;
  overrides?: Partial<TumpelApi>;
} = {}): TumpelApi => {
  let crews = CREWS;
  let subscriptions = withReports ? WORK : WORK.map(({ report: _, ...item }): Subscription => item);
  const found = <T>(item: T | undefined, what: string): T => {
    if (item === undefined)
      throw problem(404, "NotFound", `No such ${what}`, `This tenant has no ${what} here.`, "Go back.");
    return item;
  };
  const findWork = (subscriptionId: string): Subscription =>
    found(
      subscriptions.find((item) => item.subscriptionId === subscriptionId),
      "work",
    );
  const store = (next: Subscription): Subscription => {
    subscriptions = subscriptions.map((item) => (item.subscriptionId === next.subscriptionId ? next : item));
    return next;
  };
  return fakeApi({
    listPersonas: async () => CREW_PERSONAS,
    listArbiters: async () => ARBITERS,
    listCrews: async ({ search = "" }) => ({
      items: crews.filter((item) => item.name.toLowerCase().includes(search.toLowerCase())),
      nextCursor: null,
    }),
    getCrew: async (crewId) =>
      found(
        crews.find((item) => item.crewId === crewId),
        "crew",
      ),
    updateCrew: async (crewId, update) => {
      crews = crews.map((item) => (item.crewId === crewId ? { ...item, ...update } : item));
      return found(
        crews.find((item) => item.crewId === crewId),
        "crew",
      );
    },
    listSubscriptions: async ({ crewId, sessionId, state }) => ({
      items: subscriptions
        .filter(
          (item) =>
            (crewId === undefined || item.crewId === crewId) &&
            (sessionId === undefined || item.sessionId === sessionId) &&
            (state === undefined || item.state === state),
        )
        .map(summaryOf),
      nextCursor: null,
    }),
    getSubscription: async (subscriptionId) => {
      const item = findWork(subscriptionId);
      const progress = progressOf(item.report);
      return progress === undefined ? item : { ...item, progress };
    },
    listEvents: async ({ sessionId, afterEventId = 0 }) =>
      sessionId === ASKED.sessionId && afterEventId < ASKED.eventId
        ? { events: [ASKED], lastEventId: ASKED.eventId }
        : { events: [], lastEventId: afterEventId },
    listOlderTurns: askingTurns,
    listSteers: async () => [],
    pauseSubscription: async (subscriptionId, message) =>
      store({
        ...findWork(subscriptionId),
        state: "Paused",
        reason: { kind: "ByRequest", message },
        pausedAt: inTime(0),
      }),
    resumeSubscription: async (subscriptionId) => store({ ...findWork(subscriptionId), state: "Active" }),
    listSessions: async ({ tag = [], archived, failed }) => ({
      items: ALL_SESSIONS.filter((item): item is FixtureSession & SessionSummary => {
        const fails = item.state === "Failed" || failureLabel(item) !== undefined;
        return (
          (archived === undefined || (item.state === "Archived") === archived) &&
          (failed === undefined || fails === failed) &&
          tag.every((wanted) => item.tags.includes(wanted))
        );
      }).toSorted((left, right) => right.updatedAt - left.updatedAt),
      nextCursor: null,
    }),
    getSession: async (sessionId) =>
      found(
        ALL_SESSIONS.find((item) => item.sessionId === sessionId),
        "session",
      ),
    ...overrides,
  });
};
