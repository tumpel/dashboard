import type {
  ConnectorTriggerSource,
  ScheduleTriggerSource,
  Trigger,
  TriggerCondition,
  TriggerEvent,
  TriggerStartRefused,
  TriggerTestResult,
  TumpelApi,
} from "../api/port";

export type TriggerOperation =
  | "listTriggers"
  | "getTrigger"
  | "createTrigger"
  | "updateTrigger"
  | "deleteTrigger"
  | "pauseTrigger"
  | "resumeTrigger"
  | "testTrigger"
  | "listEvents";

const TENANT_ID = "tnt_placeholder01";
const CREATED = Date.parse("2026-11-10T09:30:00+01:00");
const NOW = Date.parse("2026-11-15T14:02:11+01:00");

const trigger = (
  triggerId: string,
  name: string,
  event: TriggerEvent,
  conditions: TriggerCondition[],
  personaId: string,
  prompt: string,
): Trigger => ({
  triggerId,
  tenantId: TENANT_ID,
  name,
  source: { kind: "GitHub", event, conditions },
  personaId,
  model: "claude-opus-5-5",
  prompt,
  principalId: "prn_placeholder01",
  createdAt: CREATED,
  updatedAt: CREATED,
});

const connectorTrigger = (
  triggerId: string,
  name: string,
  source: ConnectorTriggerSource,
  prompt: string,
): Trigger => ({ ...trigger(triggerId, name, "push", [], "prs_placeholder01", prompt), source });

export const TRIGGERS: Trigger[] = [
  trigger(
    "trg_placeholder01",
    "post-merge-review",
    "pull_request",
    [
      { field: "repository.full_name", values: ["owner/docs-site"] },
      { field: "action", values: ["closed"] },
      { field: "pull_request.merged", values: ["true"] },
      { field: "pull_request.merged_by.login", values: ["placeholder-user"] },
    ],
    "prs_placeholder03",
    "{{pull_request.merged_by.login}} merged {{pull_request.html_url}} as {{pull_request.merge_commit_sha}}. Review the merged change and open an issue for each problem you find.",
  ),
  trigger(
    "trg_placeholder02",
    "agent-review",
    "status",
    [
      { field: "repository.full_name", values: ["owner/repo-name"] },
      { field: "context", values: ["agent-review"] },
      { field: "state", values: ["pending"] },
    ],
    "prs_placeholder01",
    "Review the pull request {{target_url}} at commit {{sha}}.",
  ),
  trigger(
    "trg_placeholder03",
    "work-on-label",
    "issues",
    [
      { field: "action", values: ["labeled"] },
      { field: "label.name", values: ["agent:work"] },
    ],
    "prs_placeholder02",
    "Work on {{issue.html_url}}. Open a pull request that closes it.",
  ),
  {
    ...trigger(
      "trg_placeholder04",
      "wake-foreman-pr-12-check_suite",
      "check_suite",
      [
        { field: "repository.full_name", values: ["owner/repo-name"] },
        { field: "action", values: ["completed"] },
        { field: "check_suite.app.slug", values: ["github-actions"] },
      ],
      "prs_placeholder01",
      "Checks finished on {{check_suite.head_sha}}. Read the pull request and carry on.",
    ),
    sessionId: "ses_placeholder01",
  },
  connectorTrigger(
    "trg_placeholder05",
    "scrape-on-request",
    {
      kind: "Connector",
      connectorId: "con_placeholder02",
      event: "scrape.requested",
      conditions: [{ field: "data.kind", values: ["holiday"] }],
      repository: "https://github.com/owner/scraper",
    },
    "Scrape {{data.url}} and post the result to item {{data.itemId}} through the Issue tracker tools.",
  ),
  {
    ...connectorTrigger(
      "trg_placeholder06",
      "wake-ses-placeholder01-answer",
      {
        kind: "Connector",
        connectorId: "con_placeholder02",
        event: "answer.posted",
        conditions: [{ field: "data.sessionId", values: ["ses_placeholder01"] }],
      },
      "Your question {{data.questionId}} has an answer. Read it and carry on.",
    ),
    sessionId: "ses_placeholder01",
  },
];

const schedule = (triggerId: string, name: string, source: ScheduleTriggerSource, prompt: string): Trigger => ({
  ...trigger(triggerId, name, "push", [], "prs_placeholder01", prompt),
  model: undefined,
  source,
});

const ARMED_AT = "2026-11-16T09:00:00+01:00";

export const SCHEDULES: Trigger[] = [
  schedule(
    "trg_placeholder07",
    "weekday-wake-up",
    {
      kind: "Schedule",
      when: { kind: "Cron", expression: "0 9 * * 1-5", timeZone: "Europe/Amsterdam" },
      repository: "https://github.com/owner/repo-name",
      state: { kind: "Armed", nextRunAt: ARMED_AT },
      lastRun: { kind: "Ran", dueAt: "2026-11-13T09:00:00+01:00", firedAt: "2026-11-13T09:00:02+01:00" },
    },
    "Check which sessions ran out of usage credits and restart the ones whose limit has reset.",
  ),
  {
    ...schedule(
      "trg_placeholder08",
      "release-follow-up",
      {
        kind: "Schedule",
        when: { kind: "Cron", expression: "*/30 * * * *", timeZone: "UTC" },
        state: { kind: "Paused", pausedAt: "2026-11-15T13:20:00+01:00" },
        lastRun: { kind: "Ran", dueAt: "2026-11-15T12:00:00Z", firedAt: "2026-11-15T12:00:01Z" },
      },
      "Check the release pipeline and report anything stuck.",
    ),
    sessionId: "ses_placeholder01",
  },
  {
    ...schedule(
      "trg_placeholder10",
      "usage-reset-handover",
      {
        kind: "Schedule",
        when: { kind: "At", at: "2026-11-16T07:00:00+01:00" },
        repository: "https://github.com/owner/repo-name",
        state: { kind: "Armed", nextRunAt: "2026-11-16T07:00:00+01:00" },
        lastRun: { kind: "Never" },
      },
      "Take over the release follow-up. Read the linked transcript, then continue the open work.",
    ),
    handover: { sessionId: "ses_placeholder01" },
  },
];

const LAST_RUNS: Record<string, number> = {
  trg_placeholder01: NOW - 82 * 60_000,
  trg_placeholder02: NOW - 9 * 24 * 3_600_000,
  trg_placeholder03: NOW - 2 * 3_600_000,
};

export const REFUSALS: TriggerStartRefused[] = [
  {
    event: "TriggerStartRefused",
    eventId: 41,
    tenantId: TENANT_ID,
    createdAt: NOW - 2 * 3_600_000,
    triggerId: "trg_placeholder03",
    deliveryId: "a03c7e10-4b2f-11f1-9c1e-placeholder",
    refusal: { code: "NoHostOnline", detail: "No host is online with a free box slot. Start a host, then redeliver." },
  },
  {
    event: "TriggerStartRefused",
    eventId: 37,
    tenantId: TENANT_ID,
    createdAt: NOW - 26 * 3_600_000,
    triggerId: "trg_placeholder01",
    deliveryId: "77be0a42-4a62-11f1-8d3a-placeholder",
    refusal: {
      code: "TriggerFieldMissing",
      detail:
        "The event has no pull_request.merge_commit_sha, which the prompt names. Test the trigger on the payload.",
    },
  },
];

export const TEST_RESULT: TriggerTestResult = {
  matched: false,
  conditions: [
    { field: "repository.full_name", values: ["owner/docs-site"], actual: ['"owner/docs-site"'], holds: true },
    { field: "action", values: ["closed"], actual: ['"closed"'], holds: true },
    { field: "pull_request.merged", values: ["true"], actual: ["false"], holds: false },
    { field: "pull_request.merged_by.login", values: ["placeholder-user"], actual: [], holds: false },
  ],
  prompt:
    "{{pull_request.merged_by.login}} merged https://github.com/owner/docs-site/pull/88 as {{pull_request.merge_commit_sha}}. Review the merged change and open an issue for each problem you find.",
  missingFields: ["pull_request.merged_by.login", "pull_request.merge_commit_sha"],
};

export const triggerFakes = (): Pick<TumpelApi, TriggerOperation> => {
  let triggers = [...SCHEDULES, ...TRIGGERS];
  const find = (triggerId: string): Trigger => {
    const found = triggers.find((item) => item.triggerId === triggerId);
    if (found === undefined) throw new Error(`no trigger fixture ${triggerId}`);
    return found;
  };
  const setState = (triggerId: string, state: ScheduleTriggerSource["state"]): Trigger => {
    const found = find(triggerId);
    if (found.source.kind !== "Schedule") throw new Error(`trigger fixture ${triggerId} is not a schedule`);
    const saved = { ...found, source: { ...found.source, state } };
    triggers = triggers.map((item) => (item.triggerId === triggerId ? saved : item));
    return saved;
  };
  return {
    listTriggers: async () => triggers.map((item) => ({ ...item, lastRunAt: LAST_RUNS[item.triggerId] })),
    getTrigger: async (triggerId) => find(triggerId),
    createTrigger: async ({ source, ...created }) => {
      if (source.kind !== "Schedule") {
        return { ...find("trg_placeholder01"), ...created, source, triggerId: "trg_placeholder09" };
      }
      const saved: Trigger = {
        ...find("trg_placeholder07"),
        ...created,
        source: { ...source, state: { kind: "Armed", nextRunAt: ARMED_AT }, lastRun: { kind: "Never" } },
        triggerId: "trg_placeholder11",
      };
      triggers = [saved, ...triggers];
      return saved;
    },
    updateTrigger: async (triggerId, { source, ...patch }) => {
      const trigger = find(triggerId);
      if (source?.kind !== "Schedule") {
        return { ...trigger, ...patch, source: source ?? trigger.source, updatedAt: Date.now() };
      }
      if (trigger.source.kind !== "Schedule") throw new Error(`trigger fixture ${triggerId} is not a schedule`);
      const saved: Trigger = {
        ...trigger,
        ...patch,
        source: { ...source, state: trigger.source.state, lastRun: trigger.source.lastRun },
        updatedAt: Date.now(),
      };
      triggers = triggers.map((item) => (item.triggerId === triggerId ? saved : item));
      return saved;
    },
    deleteTrigger: async () => undefined,
    pauseTrigger: async (triggerId) => setState(triggerId, { kind: "Paused", pausedAt: new Date().toISOString() }),
    resumeTrigger: async (triggerId) => setState(triggerId, { kind: "Armed", nextRunAt: ARMED_AT }),
    testTrigger: async () => TEST_RESULT,
    listEvents: async (query) => ({
      events:
        (query.afterEventId ?? 0) < 41
          ? REFUSALS.filter((event) => query.triggerId === undefined || event.triggerId === query.triggerId)
          : [],
      lastEventId: 41,
    }),
  };
};
