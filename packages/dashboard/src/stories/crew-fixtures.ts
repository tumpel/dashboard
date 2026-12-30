import type { Arbiter, Crew, Subscription, TumpelApi } from "../api/port";
import { fakeApi, NOW, PERSONAS, problem, SESSIONS, TENANT_ID } from "./harness";
import type { PlacedSession } from "./session-fixtures";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const inTime = (milliseconds: number): string => new Date(NOW + milliseconds).toISOString();

const [PERSONA] = PERSONAS;
const [SESSION] = SESSIONS;
if (PERSONA === undefined || SESSION === undefined) throw new Error("The crew stories need a persona and a session");

const CREW_PERSONAS = Object.entries({
  prs_foreman: "Team lead",
  prs_builder: "Builder",
  prs_reviewer: "Reviewer",
  prs_tester: "Tester",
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
const TESTER = {
  personaId: "prs_tester",
  model: "placeholder-small",
  description: "Runs the slow suites and reports what fails.",
};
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
  crew("crw_release", "Release crew", [BUILDER, REVIEWER, TESTER], { kind: "Arbiter", arbiterId: "arb_judge" }, DAY),
  crew("crw_docs", "Docs crew", [WRITER, REVIEWER], { kind: "Foreman" }, 3 * DAY),
  crew("crw_deps", "Dependency crew", [BUILDER], { kind: "Foreman" }, 6 * DAY),
  crew(
    "crw_support",
    "Support tooling and incident follow-up crew",
    [BUILDER, REVIEWER],
    { kind: "Arbiter", arbiterId: "arb_cost" },
    12 * DAY,
  ),
];

const work = (subscriptionId: string, crewId: string, goal: string, prompt: string, age: number) => ({
  subscriptionId,
  tenantId: TENANT_ID,
  sessionId: `ses_foreman_${subscriptionId}`,
  crewId,
  goal,
  prompt,
  events: ["TurnCompleted" as const, "TurnFailed" as const],
  crewTags: [`crew:${subscriptionId.replaceAll("_", "-")}`],
  spineItem: `https://tracker.example.com/items/${subscriptionId}`,
  expiresAt: inTime(2 * DAY),
  cursorEventId: 0,
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  createdAt: NOW - age,
  updatedAt: NOW - age,
});

const QUESTION = "Two guides describe a page that no longer exists. Do we delete them or send readers to the new page?";

const WORK: Subscription[] = [
  {
    ...work(
      "sub_release",
      "crw_release",
      "Version 4 is released: every open release issue is closed, the checks are green and the notes are published.",
      "1. List the open release issues.\n2. Give each issue to a builder session.\n3. Send every pull request to the reviewer.\n4. Merge once the review and the checks pass.\n5. Have the notes written, then publish the release.",
      5 * HOUR,
    ),
    state: "Active",
  },
  {
    ...work(
      "sub_support",
      "crw_support",
      "Every alert names the page that fixes it.",
      "Go through the alerts one by one. Give each to a builder session.",
      9 * HOUR,
    ),
    state: "Active",
  },
  {
    ...work(
      "sub_guides",
      "crw_docs",
      "Every guide matches the new settings pages, with a fresh screenshot for each step.",
      "1. List the guides that show a settings page.\n2. Give each guide to a writer session.\n3. Ask before a guide is removed.",
      26 * HOUR,
    ),
    state: "Paused",
    reason: {
      kind: "ByRequest",
      message: QUESTION,
    },
    pausedAt: inTime(-20 * MINUTE),
  },
  {
    ...work(
      "sub_links",
      "crw_docs",
      "No guide has a broken link.",
      "Check the links in every guide. Give each guide with a broken link to a writer session.",
      3 * DAY,
    ),
    state: "Paused",
    reason: { kind: "CrewFailing" },
    pausedAt: inTime(-7 * HOUR),
  },
  {
    ...work(
      "sub_checkout",
      "crw_release",
      "The checkout tests pass ten times in a row.",
      "Find what makes the tests flaky, fix it and prove it with ten runs.",
      4 * DAY,
    ),
    state: "Ended",
    reason: "GoalMet",
    endedAt: inTime(-3 * DAY),
  },
  {
    ...work(
      "sub_images",
      "crw_release",
      "Every image on the site loads in under one second.",
      "Measure each page, then give the slow ones to builder sessions.",
      15 * DAY,
    ),
    state: "Ended",
    reason: "Expired",
    endedAt: inTime(-13 * DAY),
  },
];

const session = (
  sessionId: string,
  title: string,
  state: "Queued" | "Running" | "Idle" | "Suspended" | "Stopped" | "Failed" | "Archived",
  age: number,
  repository = "https://github.com/owner/repo-name",
): PlacedSession => ({
  ...SESSION,
  sessionId,
  title,
  state,
  repository,
  spineItem: undefined,
  updatedAt: NOW - age,
});

const ASKED = {
  event: "QuestionAsked" as const,
  eventId: 7,
  tenantId: TENANT_ID,
  createdAt: NOW - 20 * MINUTE,
  subscriptionId: "sub_guides",
  sessionId: "ses_foreman_sub_guides",
  question: QUESTION,
};

const FOREMEN: PlacedSession[] = [
  session("ses_foreman_sub_release", "Release version 4", "Idle", 4 * MINUTE),
  session("ses_foreman_sub_support", "Link alerts to their fixes", "Running", MINUTE),
  session("ses_foreman_sub_guides", "Update the guides", "Suspended", 20 * MINUTE),
  session("ses_foreman_sub_links", "Repair broken links", "Suspended", 7 * HOUR),
  session("ses_foreman_sub_checkout", "Fix the flaky checkout tests", "Archived", 3 * DAY),
  session("ses_foreman_sub_images", "Speed up the images", "Stopped", 13 * DAY),
];

const CREW_SESSIONS: Record<string, PlacedSession[]> = {
  "crew:sub-release": [
    session("ses_review", "Review the date library upgrade", "Queued", 0),
    session("ses_dates", "Upgrade the date library and every format that depends on it", "Running", MINUTE),
    session("ses_preview", "Publish the preview build", "Failed", 12 * MINUTE, "https://github.com/owner/other-repo"),
    session("ses_notes", "Write the release notes", "Idle", 38 * MINUTE, "https://github.com/owner/docs-site"),
    session("ses_flags", "Remove the old feature flags", "Stopped", 2 * HOUR),
  ],
  "crew:sub-support": [session("ses_alerts", "Link the billing alerts", "Running", 2 * MINUTE)],
  "crew:sub-guides": [
    session("ses_guide_a", "Update the sign-in guide", "Idle", 31 * MINUTE, "https://github.com/owner/docs-site"),
    session("ses_guide_b", "Update the billing guide", "Stopped", 3 * HOUR, "https://github.com/owner/docs-site"),
  ],
  "crew:sub-links": [
    session("ses_links", "Repair links in the start guide", "Failed", 7 * HOUR, "https://github.com/owner/docs-site"),
  ],
  "crew:sub-checkout": [session("ses_checkout", "Fix the flaky checkout test", "Archived", 3 * DAY)],
  "crew:sub-images": [session("ses_images", "Shrink the home page images", "Archived", 13 * DAY)],
};

const foremanTurn = (sessionId: string, turnId: string, createdAt: number) => ({
  ...SESSION.lastTurn,
  turnId,
  sessionId,
  createdAt,
  updatedAt: createdAt,
});

const askingTurns: TumpelApi["listOlderTurns"] = async (sessionId) => ({
  items: [foremanTurn(sessionId, "trn_asking", NOW - 25 * MINUTE)],
  nextCursor: null,
});

export const answeredTurns: TumpelApi["listOlderTurns"] = async (sessionId) => ({
  items: [
    {
      ...foremanTurn(sessionId, "trn_answer", NOW - 2 * MINUTE),
      sender: { kind: "Person" as const, principalId: "prn_placeholder01" },
    },
  ],
  nextCursor: null,
});

export const crewApi = (overrides: Partial<TumpelApi> = {}): TumpelApi => {
  let crews = CREWS;
  let subscriptions = WORK;
  const found = <T>(item: T | undefined, what: string): T => {
    if (item === undefined)
      throw problem(404, "NotFound", `No such ${what}`, `This tenant has no ${what} here.`, "Go back.");
    return item;
  };
  const workOf = (subscriptionId: string): Subscription =>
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
    listSubscriptions: async ({ crewId, state }) => ({
      items: subscriptions.filter((item) => item.crewId === crewId && item.state === state),
      nextCursor: null,
    }),
    getSubscription: async (subscriptionId) => workOf(subscriptionId),
    listEvents: async ({ sessionId, afterEventId = 0 }) => ({
      events: sessionId === ASKED.sessionId && afterEventId < ASKED.eventId ? [ASKED] : [],
      lastEventId: ASKED.eventId,
    }),
    listOlderTurns: askingTurns,
    listSteers: async () => [],
    pauseSubscription: async (subscriptionId, message) =>
      store({
        ...workOf(subscriptionId),
        state: "Paused",
        reason: { kind: "ByRequest", message },
        pausedAt: inTime(0),
      }),
    resumeSubscription: async (subscriptionId) => store({ ...workOf(subscriptionId), state: "Active" }),
    listSessions: async ({ tag: [tag = ""] = [] }) => ({ items: CREW_SESSIONS[tag] ?? [], nextCursor: null }),
    getSession: async (sessionId) =>
      found(
        FOREMEN.find((item) => item.sessionId === sessionId),
        "session",
      ),
    ...overrides,
  });
};
