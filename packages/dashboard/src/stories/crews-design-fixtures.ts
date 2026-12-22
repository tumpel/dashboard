import type { Arbiter, Crew, Decoded, PersonaSummary, SessionSummary } from "../api/port";
import { TENANT_ID } from "./harness";

export type Work = Exclude<Decoded<"SubscriptionSchema">, { state: "Unrecognised" }>;
export type CrewSession = Pick<SessionSummary, "sessionId" | "name" | "state" | "repository" | "updatedAt">;

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const inTime = (milliseconds: number): string => new Date(NOW + milliseconds).toISOString();

export const PERSONAS: Pick<PersonaSummary, "personaId" | "name">[] = [
  { personaId: "prs_foreman", name: "Team lead" },
  { personaId: "prs_builder", name: "Builder" },
  { personaId: "prs_reviewer", name: "Reviewer" },
  { personaId: "prs_tester", name: "Tester" },
  { personaId: "prs_writer", name: "Writer" },
];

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

export const ARBITERS = [arbiter("arb_judge", "Judge"), arbiter("arb_cost", "Lowest cost")];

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

export const CREWS: Crew[] = [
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

export const WORK: Work[] = [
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
      message: "Two guides describe a page that no longer exists. Do we delete them or send readers to the new page?",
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
  name: string,
  state: CrewSession["state"],
  age: number,
  repository = "https://github.com/owner/repo-name",
): CrewSession => ({ sessionId, name, state, repository, updatedAt: NOW - age });

const FOREMEN: Record<string, CrewSession> = {
  sub_release: session("ses_foreman_sub_release", "Release version 4", "Idle", 4 * MINUTE),
  sub_support: session("ses_foreman_sub_support", "Link alerts to their fixes", "Running", MINUTE),
  sub_guides: session("ses_foreman_sub_guides", "Update the guides", "Suspended", 20 * MINUTE),
  sub_links: session("ses_foreman_sub_links", "Repair broken links", "Suspended", 7 * HOUR),
  sub_checkout: session("ses_foreman_sub_checkout", "Fix the flaky checkout tests", "Archived", 3 * DAY),
  sub_images: session("ses_foreman_sub_images", "Speed up the images", "Stopped", 13 * DAY),
};

const CREW_SESSIONS: Record<string, CrewSession[]> = {
  sub_release: [
    session("ses_review", "Review the date library upgrade", "Queued", 0),
    session("ses_dates", "Upgrade the date library and every format that depends on it", "Running", MINUTE),
    session("ses_preview", "Publish the preview build", "Failed", 12 * MINUTE, "https://github.com/owner/other-repo"),
    session("ses_notes", "Write the release notes", "Idle", 38 * MINUTE, "https://github.com/owner/docs-site"),
    session("ses_flags", "Remove the old feature flags", "Stopped", 2 * HOUR),
  ],
  sub_support: [session("ses_alerts", "Link the billing alerts", "Running", 2 * MINUTE)],
  sub_guides: [
    session("ses_guide_a", "Update the sign-in guide", "Idle", 31 * MINUTE, "https://github.com/owner/docs-site"),
    session("ses_guide_b", "Update the billing guide", "Stopped", 3 * HOUR, "https://github.com/owner/docs-site"),
  ],
  sub_links: [
    session("ses_links", "Repair links in the start guide", "Failed", 7 * HOUR, "https://github.com/owner/docs-site"),
  ],
  sub_checkout: [session("ses_checkout", "Fix the flaky checkout test", "Archived", 3 * DAY)],
  sub_images: [session("ses_images", "Shrink the home page images", "Archived", 13 * DAY)],
};

export const sessionsOf = (work: Work): { foreman: CrewSession; crew: CrewSession[] } => {
  const foreman = FOREMEN[work.subscriptionId];
  const crew = CREW_SESSIONS[work.subscriptionId];
  if (foreman === undefined || crew === undefined) throw new Error(`No sessions for ${work.subscriptionId}`);
  return { foreman, crew };
};
