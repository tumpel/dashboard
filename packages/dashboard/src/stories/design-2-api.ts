import type { Crew, SessionListQuery, SessionSummary, Subscription, TumpelApi } from "../api/port";
import { lastTurnFailed } from "../fleet";
import { titleOf, type WorkReport, type WorkTask } from "../preview-contract";
import {
  DAY,
  DESIGN_2_SESSIONS,
  GUIDES_WORK,
  HOUR,
  ISSUE,
  PAID_QUESTION,
  PAID_WORK,
  PULL,
  RELEASE_WORK,
  STOCK,
  workOf,
} from "./design-2-sessions";
import { PERSONAS, problem, TENANT_ID } from "./harness";
import { designApi } from "./session-page-fakes";
import { at, isoAt } from "./session-page-fixtures";

type Reported = Subscription & { report?: WorkReport };

const task = (state: WorkTask["state"], title: string, note?: string, url?: string): WorkTask => ({
  title,
  state,
  ...(note !== undefined && { note }),
  ...(url !== undefined && { url }),
});

const reported = (work: Subscription, minutesAgo: number, title: string, tasks: WorkTask[]): Reported => ({
  ...work,
  report: { title, tasks, reportedAt: isoAt(minutesAgo) },
});

const WORK: Reported[] = [
  reported(PAID_WORK, 35, "Orders that were paid twice", [
    task("Done", "Find the orders that were paid twice", "17 orders, 1,204 euro"),
    task("Blocked", "Pay the customers back", "Waits for your answer"),
    task("Open", "Refuse a second payment for the same order"),
  ]),
  reported(RELEASE_WORK, 4, "Release version 4 of the shop", [
    task("Done", "Remember the basket for thirty days", undefined, PULL(409)),
    task("Done", "Let a shop owner choose the order of products", undefined, PULL(405)),
    task("Done", "Ask for the phone number only when the carrier needs it", undefined, PULL(401)),
    task("Open", "Move every date to the new date library", "Half of the packages are done", PULL(412)),
    task(
      "Blocked",
      "Load the product list in pages",
      "The search index takes 41 minutes to build, longer than a turn. I split it in two.",
      PULL(415),
    ),
    task("Open", "Round the tax per order, not per product", "In review", PULL(418)),
    task("Open", "Write the notes for version 4", "Written. Asks if shop owners get them by mail."),
  ]),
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
        ISSUE(366),
      ),
      state: "Active",
    },
    50,
    "Every page loads within a second",
    [
      task("Done", "Home page", "0.8 s", PULL(388)),
      task("Done", "Product page", "0.9 s", PULL(390)),
      task("Done", "Basket", "0.6 s", PULL(393)),
      task("Done", "Checkout", "0.9 s", PULL(396)),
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
      ISSUE(371),
    ),
    state: "Active",
  },
  GUIDES_WORK,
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
        ISSUE(30, STOCK),
        "crw_support",
      ),
      state: "Active",
    },
    7,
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
        ISSUE(341),
      ),
      state: "Ended",
      reason: "GoalMet",
      endedAt: isoAt(9 * DAY),
    },
    9 * DAY,
    "Pay with a phone in the shop app",
    [
      task("Done", "Add the button", undefined, PULL(344)),
      task("Done", "Handle a refused payment", undefined, PULL(347)),
      task("Done", "Turn it on for everyone", undefined, PULL(352)),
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
      ISSUE(322),
    ),
    state: "Ended",
    reason: "Expired",
    endedAt: isoAt(20 * DAY),
  },
];

const crew = (crewId: string, name: string, members: Crew["members"], age: number): Crew => ({
  crewId,
  tenantId: TENANT_ID,
  name,
  foremanPersonaId: "prs_foreman",
  members,
  picker: { kind: "Foreman" },
  createdAt: at(age),
  updatedAt: at(age),
});
const BUILDER = { personaId: "prs_builder", description: "Writes the change and its tests." };
const REVIEWER = { personaId: "prs_reviewer", description: "Reviews each pull request before it merges." };
const WRITER = { personaId: "prs_writer", description: "Writes the guides and the release notes." };

const CREWS: Crew[] = [
  crew("crw_shop", "Shop crew", [BUILDER, REVIEWER, WRITER], 40 * DAY),
  crew("crw_docs", "Docs crew", [WRITER, REVIEWER], 30 * DAY),
  crew("crw_support", "Support tools and follow-up of incidents crew", [BUILDER, REVIEWER], 20 * DAY),
  crew("crw_deps", "Dependency crew", [BUILDER], 6 * DAY),
];

const ASKED = {
  event: "QuestionAsked" as const,
  eventId: 7100,
  tenantId: TENANT_ID,
  createdAt: at(35),
  subscriptionId: PAID_WORK.subscriptionId,
  sessionId: PAID_WORK.sessionId,
  question: PAID_QUESTION,
};

const NAMES = { prs_foreman: "Foreman", prs_builder: "Builder", prs_reviewer: "Reviewer", prs_writer: "Writer" };
const PEOPLE = PERSONAS.slice(0, 1).flatMap((persona) =>
  Object.entries(NAMES).map(([personaId, name]) => ({ ...persona, personaId, name, files: [] })),
);

const summaryOf = ({ report, ...work }: Reported): Subscription => {
  if (report === undefined) return work;
  const count = (state: WorkTask["state"]) => report.tasks.filter((item) => item.state === state).length;
  const { title, reportedAt, tasks } = report;
  return {
    ...work,
    ...{ progress: { title, reportedAt, total: tasks.length, done: count("Done"), blocked: count("Blocked") } },
  };
};

const PAGE = 14;
const keeps = (session: SessionSummary, query: Partial<SessionListQuery>): boolean => {
  const { search = "", state, personaId, tag = [], failed, archived } = query;
  const fails = session.state === "Failed" || lastTurnFailed(session);
  return (
    (state === undefined || session.state === state) &&
    (personaId === undefined || session.personaId === personaId) &&
    (failed === undefined || fails === failed) &&
    (archived === undefined || (session.state === "Archived") === archived) &&
    tag.every((item) => session.tags.includes(item)) &&
    `${titleOf(session) ?? ""} ${session.name ?? ""} ${session.repository}`.toLowerCase().includes(search.toLowerCase())
  );
};

export const design2Api = ({
  withReports = true,
  overrides = {},
}: {
  withReports?: boolean;
  overrides?: Partial<TumpelApi>;
} = {}): TumpelApi => {
  let work = withReports ? WORK : WORK.map(({ report: _, ...item }): Reported => item);
  const base = designApi(DESIGN_2_SESSIONS);
  const titles = new Map<string, string>();
  const missing = (what: string) =>
    problem(404, "NotFound", `No such ${what}`, `This tenant has no ${what} here.`, "Go back.");
  const crewOf = (crewId: string): Crew => {
    const found = CREWS.find((item) => item.crewId === crewId);
    if (found === undefined) throw missing("crew");
    return found;
  };
  const find = (subscriptionId: string): Reported => {
    const found = work.find((item) => item.subscriptionId === subscriptionId);
    if (found === undefined) throw missing("work");
    return found;
  };
  const store = (next: Reported): Subscription => {
    work = work.map((item) => (item.subscriptionId === next.subscriptionId ? next : item));
    return next;
  };
  const renamed = <T extends SessionSummary>(session: T): T => {
    const title = titles.get(session.sessionId);
    return title === undefined ? session : { ...session, ...{ title } };
  };
  const api: TumpelApi = {
    ...base,
    whoami: async () => {
      const me = await base.whoami();
      return { ...me, principal: { ...me.principal, email: "Your account" } };
    },
    listMembers: async () =>
      (await base.listMembers()).map((member, index) => ({
        ...member,
        email: index === 0 ? "You" : `Member ${index + 1}`,
      })),
    listPersonas: async () => PEOPLE,
    listCrews: async ({ search = "" }) => ({
      items: CREWS.filter(({ name }) => name.toLowerCase().includes(search.toLowerCase())),
      nextCursor: null,
    }),
    getCrew: async (crewId) => crewOf(crewId),
    listSubscriptions: async ({ crewId, sessionId, state }) => ({
      items: work
        .filter(
          (item) =>
            (crewId === undefined || item.crewId === crewId) &&
            (sessionId === undefined || item.sessionId === sessionId) &&
            (state === undefined || item.state === state),
        )
        .map(summaryOf),
      nextCursor: null,
    }),
    listEvents: async ({ sessionId, afterEventId = 0 }) =>
      sessionId === ASKED.sessionId && afterEventId < ASKED.eventId
        ? { events: [ASKED], lastEventId: ASKED.eventId }
        : { events: [], lastEventId: afterEventId },
    getSubscription: async (subscriptionId) => summaryOfFull(find(subscriptionId)),
    pauseSubscription: async (subscriptionId, message) =>
      store({ ...find(subscriptionId), state: "Paused", reason: { kind: "ByRequest", message }, pausedAt: isoAt(0) }),
    resumeSubscription: async (subscriptionId) => store({ ...find(subscriptionId), state: "Active" }),
    getSession: async (sessionId) => {
      if (!DESIGN_2_SESSIONS.some(({ session }) => session.sessionId === sessionId)) throw missing("session");
      return renamed(await base.getSession(sessionId));
    },
    setSessionTitle: async (sessionId, title) => {
      titles.set(sessionId, title);
      return renamed(await base.getSession(sessionId));
    },
    listSessions: async (query) => {
      const all = await Promise.all(DESIGN_2_SESSIONS.map(({ session }) => base.getSession(session.sessionId)));
      const listed = all
        .map(renamed)
        .filter((session) => keeps(session, query))
        .sort((left, right) => right.updatedAt - left.updatedAt);
      const start = query.after === undefined ? 0 : listed.findIndex((item) => item.sessionId === query.after) + 1;
      const items = listed.slice(start, start + PAGE);
      return { items, nextCursor: start + PAGE < listed.length ? (items.at(-1)?.sessionId ?? null) : null };
    },
    getSessionView: async (sessionId) => {
      const view = await base.getSessionView(sessionId);
      return { ...view, session: renamed(view.session) };
    },
    ...overrides,
  };
  return api;
};

const summaryOfFull = (work: Reported): Subscription => ({ ...summaryOf(work), ...{ report: work.report } });

export const loseConnection =
  (after: number): TumpelApi["followEvents"] =>
  (listener) => {
    const timer = setTimeout(() => listener.onLost?.(), after);
    return {
      setTranscriptFollows: (sessions) => listener.onTranscript({ event: "TranscriptFollowing", sessions }),
      stop: () => clearTimeout(timer),
    };
  };
