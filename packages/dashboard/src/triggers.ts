import { DraftTriggerTestSchema, GitHubTriggerEventSchema, TriggerSourceSchema } from "@tumpel/schemas";
import { CronExpressionParser } from "cron-parser";
import cronstrue from "cronstrue";
import {
  ApiFailure,
  type Connector,
  type EventPage,
  type EventQuery,
  type ScheduleTriggerSource,
  type SessionSummary,
  type TenantEvent,
  type Trigger,
  type TriggerCondition,
  type TriggerEvent,
  type TriggerSource,
  type TriggerStartRefused,
  type TriggerSummary,
  type TumpelApi,
} from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import { formatTime } from "./fleet.ts";

export const TRIGGER_EVENTS = GitHubTriggerEventSchema.options;

export interface Preset {
  label: string;
  field: string;
  suggestions: readonly string[];
}

const preset = (label: string, field: string, suggestions: readonly string[] = []): Preset => ({
  label,
  field,
  suggestions,
});

const REPOSITORY = preset("Repository", "repository.full_name");
const SENDER = preset("Who did it", "sender.login");
const LABEL = preset("Label", "label.name");
const BOOLEAN = ["true", "false"];

export const PRESETS: Record<TriggerEvent, readonly Preset[]> = {
  pull_request: [
    REPOSITORY,
    preset("Action", "action", ["opened", "closed", "reopened", "synchronize", "ready_for_review", "labeled"]),
    preset("Merged", "pull_request.merged", BOOLEAN),
    preset("Author", "pull_request.user.login"),
    SENDER,
    preset("Merged by", "pull_request.merged_by.login"),
    preset("Base branch", "pull_request.base.ref"),
    preset("Head branch", "pull_request.head.ref"),
    LABEL,
    preset("Draft", "pull_request.draft", BOOLEAN),
  ],
  push: [REPOSITORY, preset("Ref", "ref", ["refs/heads/main"]), preset("Pusher", "pusher.name"), SENDER],
  status: [
    REPOSITORY,
    preset("Context", "context"),
    preset("State", "state", ["pending", "success", "failure", "error"]),
    SENDER,
  ],
  issues: [
    REPOSITORY,
    preset("Action", "action", ["opened", "labeled", "closed", "reopened", "assigned"]),
    LABEL,
    preset("Author", "issue.user.login"),
    SENDER,
  ],
  check_suite: [
    REPOSITORY,
    preset("Action", "action", ["completed", "requested", "rerequested"]),
    preset("App", "check_suite.app.slug", ["github-actions"]),
    preset("Conclusion", "check_suite.conclusion", ["success", "failure", "cancelled", "timed_out"]),
    preset("Head SHA", "check_suite.head_sha"),
    SENDER,
  ],
  pull_request_review: [
    REPOSITORY,
    preset("Action", "action", ["submitted", "edited", "dismissed"]),
    preset("Review state", "review.state", ["approved", "changes_requested", "commented"]),
    preset("Pull request", "pull_request.number"),
    preset("Reviewer", "review.user.login"),
    SENDER,
  ],
};

const PROMPT_FIELDS: Record<TriggerEvent, readonly string[]> = {
  pull_request: [
    "pull_request.html_url",
    "pull_request.number",
    "pull_request.head.sha",
    "pull_request.merge_commit_sha",
  ],
  push: ["after", "compare"],
  status: ["sha", "target_url"],
  issues: ["issue.html_url", "issue.number", "issue.title"],
  check_suite: ["check_suite.head_branch"],
  pull_request_review: ["review.html_url", "pull_request.html_url", "pull_request.head.sha"],
};

export type SourceEvent = { kind: "GitHub"; event: TriggerEvent } | { kind: "Connector"; event: string };

export const presetsOf = (source: SourceEvent): readonly Preset[] =>
  source.kind === "GitHub" ? PRESETS[source.event] : [];

export const promptFields = (source: SourceEvent): string[] =>
  source.kind === "GitHub" ? [...PROMPT_FIELDS[source.event], ...PRESETS[source.event].map((item) => item.field)] : [];

export const presetOf = (source: SourceEvent, field: string): Preset | undefined =>
  presetsOf(source).find((item) => item.field === field);

export const conditionLabel = (source: SourceEvent, field: string): string => presetOf(source, field)?.label ?? field;

export type FilterPart = { kind: "Text"; text: string } | { kind: "Repositories"; names: string[] };

const filterPart = (source: SourceEvent, { field, values }: TriggerCondition): FilterPart => {
  if (source.kind === "GitHub" && field === REPOSITORY.field) return { kind: "Repositories", names: values };
  return { kind: "Text", text: `${conditionLabel(source, field)} ${values.join(" or ")}` };
};

export type KnownTrigger<T extends TriggerSummary = Trigger> = Omit<T, "source"> & { source: TriggerSource };

const knownSource = (source: TriggerSummary["source"]): TriggerSource | null => {
  const known = TriggerSourceSchema.safeParse(source);
  return known.success && (known.data.kind === "GitHub" || known.data.kind === "Connector") ? known.data : null;
};

export const knownTrigger = <T extends TriggerSummary>(trigger: T): KnownTrigger<T> | null => {
  const source = knownSource(trigger.source);
  return source === null ? null : { ...trigger, source };
};

export const eventLabel = (source: TriggerSummary["source"]): string =>
  knownSource(source)?.event ?? UNRECOGNISED_LABEL;

export const sourceLabel = (source: TriggerSummary["source"], connectors: readonly Connector[]): string => {
  const known = knownSource(source);
  if (known === null) return UNRECOGNISED_LABEL;
  if (known.kind === "GitHub") return "GitHub";
  return connectors.find((connector) => connector.connectorId === known.connectorId)?.name ?? known.connectorId;
};

export const filterParts = (source: TriggerSummary["source"]): FilterPart[] => {
  const known = knownSource(source);
  if (known === null) return [{ kind: "Text", text: UNRECOGNISED_LABEL }];
  if (known.conditions.length === 0) return [{ kind: "Text", text: `Every ${known.event} event` }];
  return known.conditions.map((condition) => filterPart(known, condition));
};

export const isRefusal = (event: EventPage["events"][number]): event is TriggerStartRefused =>
  event.event === "TriggerStartRefused";

const cursorKeptAfter = (error: unknown, afterEventId: number): number => {
  if (!(error instanceof ApiFailure) || error.failure.kind !== "Problem") throw error;
  const problem = error.failure.problem;
  if (problem.code !== "EventCursorExpired" || !("oldestEventId" in problem)) throw error;
  const kept = problem.oldestEventId - 1;
  if (!(kept > afterEventId)) throw error;
  return kept;
};

export type EventOf<K extends TenantEvent["event"]> = Extract<TenantEvent, { event: K }>;

export const readKeptPage = (
  listEvents: TumpelApi["listEvents"],
  query: EventQuery & { afterEventId: number },
): Promise<EventPage> =>
  listEvents(query).catch((error: unknown) =>
    listEvents({ ...query, afterEventId: cursorKeptAfter(error, query.afterEventId) }),
  );

export const readKeptEvents = async <K extends TenantEvent["event"]>(
  listEvents: TumpelApi["listEvents"],
  kinds: readonly K[],
  about: { triggerId?: string; sessionId?: string },
): Promise<EventOf<K>[]> => {
  const isWanted = (event: EventPage["events"][number]): event is EventOf<K> =>
    kinds.some((kind) => kind === event.event);
  const kept: EventOf<K>[] = [];
  let afterEventId = 0;
  for (;;) {
    const page = await readKeptPage(listEvents, { afterEventId, event: [...kinds], ...about });
    if (page.events.length === 0) return kept;
    kept.push(...page.events.filter(isWanted));
    afterEventId = page.lastEventId;
  }
};

export type Run<S = SessionSummary> =
  | { kind: "Session"; at: number; deliveryId: string; session: S }
  | { kind: "Refused"; at: number; deliveryId: string; refused: TriggerStartRefused };

export const runsOf = <S extends Pick<SessionSummary, "createdAt" | "startedBy">>(
  triggerId: string,
  sessions: readonly S[],
  refusals: readonly TriggerStartRefused[],
): Run<S>[] => {
  const started = sessions.flatMap((session): Run<S>[] =>
    session.startedBy.kind === "Trigger" && session.startedBy.triggerId === triggerId
      ? [{ kind: "Session", at: session.createdAt, deliveryId: session.startedBy.deliveryId, session }]
      : [],
  );
  const refused = refusals
    .filter((event) => event.triggerId === triggerId)
    .map((event): Run<S> => ({ kind: "Refused", at: event.createdAt, deliveryId: event.deliveryId, refused: event }));
  return [...started, ...refused].sort((left, right) => right.at - left.at);
};

export const shortDelivery = (deliveryId: string): string =>
  deliveryId.length > 8 ? `${deliveryId.slice(0, 4)}…` : deliveryId;

export type ParsedPayload = { ok: true; payload: Record<string, unknown> } | { ok: false; reason: string };

export const parsePayload = (text: string): ParsedPayload => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: `The payload is not JSON: ${error instanceof Error ? error.message : String(error)}.` };
  }
  const payload = DraftTriggerTestSchema.shape.payload.safeParse(value);
  if (!payload.success) return { ok: false, reason: "The payload must be a JSON object, as GitHub sends it." };
  return { ok: true, payload: payload.data };
};

export type ScheduleTrigger<T extends TriggerSummary = Trigger> = T & { source: ScheduleTriggerSource };

export const isSchedule = <T extends TriggerSummary>(trigger: T): trigger is ScheduleTrigger<T> =>
  trigger.source.kind === "Schedule";

const timeOf = (iso: string): string => formatTime(Date.parse(iso));

export const scheduleWhenText = (when: ScheduleTriggerSource["when"]): string => {
  if (when.kind === "Cron") return when.expression;
  if (when.kind === "At") return `Once at ${timeOf(when.at)}`;
  return UNRECOGNISED_LABEL;
};

export const nextRunText = (state: ScheduleTriggerSource["state"]): string => {
  if (state.kind === "Armed") return timeOf(state.nextRunAt);
  if (state.kind === "Paused") return "Not scheduled";
  return UNRECOGNISED_LABEL;
};

export const lastRunText = (lastRun: ScheduleTriggerSource["lastRun"]): string => {
  if (lastRun.kind === "Ran") return timeOf(lastRun.firedAt);
  if (lastRun.kind === "Never") return "Never";
  return UNRECOGNISED_LABEL;
};

export const TIME_ZONES = ["UTC", ...Intl.supportedValuesOf("timeZone")];

export type CronPreview =
  | { ok: true; description: string; runs: { at: string; text: string }[] }
  | { ok: false; reason: string };

export const cronPreview = (expression: string, timeZone: string, now: Date): CronPreview => {
  let runs: Date[];
  let description: string;
  try {
    runs = CronExpressionParser.parse(expression, { tz: timeZone, currentDate: now })
      .take(3)
      .map((run) => run.toDate());
    description = cronstrue.toString(expression, { use24HourTimeFormat: true });
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return { ok: true, description, runs: runs.map((run) => ({ at: run.toISOString(), text: format.format(run) })) };
};

export type KnownSchedule = Omit<ScheduleTrigger, "source"> & {
  source: Omit<ScheduleTriggerSource, "when"> & {
    when: Exclude<ScheduleTriggerSource["when"], { kind: "Unrecognised" }>;
  };
};

export const knownSchedule = (trigger: ScheduleTrigger): KnownSchedule | null => {
  const { when } = trigger.source;
  return when.kind === "Unrecognised" ? null : { ...trigger, source: { ...trigger.source, when } };
};

export const isKnownSchedule = (trigger: KnownTrigger | KnownSchedule): trigger is KnownSchedule =>
  trigger.source.kind === "Schedule";
