import { RateLimitSchema, WakeTriggerLimitSchema } from "@tumpel/schemas";
import type { DeploymentLimits, LimitSignal, LimitsPatch, TenantLimits } from "./api/port.ts";

type OwnLimits = NonNullable<TenantLimits["own"]>;
export type LimitsProfile = NonNullable<TenantLimits["limits"]>;
export type ProfileKey = Exclude<keyof DeploymentLimits, "defaultTier">;
type UsageBudget = LimitsProfile["usage"][number];
type KnownBudget = NonNullable<LimitsPatch["usage"]>[number];

export type Side = "soft" | "hard";
export const SIDES: readonly Side[] = ["soft", "hard"];

export interface LimitRow {
  key: string;
  title: string;
  counts: string;
  units: string[];
  soft: number[];
  hard: number[];
  storable: number | null;
  editable: boolean;
}

const HIGHEST_RATE = RateLimitSchema.shape.hard.shape.perMinute.maxValue;
const MOST_TRIGGERS = WakeTriggerLimitSchema.shape.hard.maxValue;

const RATES = [
  { key: "writes", title: "Writes", counts: "Requests that change something, per session, sign-in or CLI" },
  { key: "reads", title: "Reads", counts: "Requests that only read, per session, sign-in or CLI" },
  {
    key: "webhookDeliveries",
    title: "Webhook deliveries",
    counts: "Events a service such as GitHub sends, per service",
  },
  {
    key: "hostFrames",
    title: "Host messages",
    counts: "What a host sends to Tumpel, such as session output and status reports, per host",
  },
] as const;

const WAKE_TRIGGERS = [
  {
    key: "wakeTriggersPerSession",
    title: "Wake-up triggers of one session",
    counts: "GitHub and connector triggers that wait to wake it. Schedules don't count",
  },
  {
    key: "wakeTriggersPerTenant",
    title: "Wake-up triggers of the tenant",
    counts: "The same for all its sessions together",
  },
] as const;

const USAGE_TITLES: Record<UsageBudget["measure"], string> = {
  Requests: "Requests",
  Writes: "Writes of the tenant",
  RowsWritten: "Rows written",
  RowsRead: "Rows read",
  Unrecognised: "Unknown",
};

const budgetKey = ({ measure, window }: UsageBudget): string => `${measure}-${window}`;

const isKnown = (budget: UsageBudget): budget is KnownBudget =>
  budget.measure !== "Unrecognised" && budget.window !== "Unrecognised";

export const rowsOf = (limits: OwnLimits): LimitRow[] => [
  ...RATES.flatMap(({ key, ...texts }) => {
    const limit = limits[key];
    if (limit === undefined) return [];
    return [
      {
        key,
        ...texts,
        units: ["per minute", "at once"],
        soft: [limit.soft.perMinute, limit.soft.burst],
        hard: [limit.hard.perMinute, limit.hard.burst],
        storable: HIGHEST_RATE,
        editable: true,
      },
    ];
  }),
  ...(limits.usage ?? []).map((budget, _, budgets) => ({
    key: budgetKey(budget),
    title: USAGE_TITLES[budget.measure],
    counts: budget.measure.startsWith("Rows")
      ? "Database rows, the whole tenant together"
      : "The whole tenant together",
    units: [`per ${budget.window.toLowerCase()}`],
    soft: [budget.soft],
    hard: [budget.hard],
    storable: null,
    editable: budgets.every(isKnown),
  })),
  ...WAKE_TRIGGERS.flatMap(({ key, ...texts }) => {
    const limit = limits[key];
    if (limit === undefined) return [];
    return [
      {
        key,
        ...texts,
        units: ["triggers"],
        soft: [limit.soft],
        hard: [limit.hard],
        storable: MOST_TRIGGERS,
        editable: true,
      },
    ];
  }),
];

export const patchOf = ({ usage }: LimitsProfile, { key, soft, hard }: LimitRow): LimitsPatch => {
  const [softFirst = 0, softBurst = 0] = soft;
  const [hardFirst = 0, hardBurst = 0] = hard;
  if (RATES.some((rate) => rate.key === key)) {
    return {
      [key]: { soft: { perMinute: softFirst, burst: softBurst }, hard: { perMinute: hardFirst, burst: hardBurst } },
    };
  }
  if (WAKE_TRIGGERS.some((limit) => limit.key === key)) return { [key]: { soft: softFirst, hard: hardFirst } };
  return {
    usage: usage
      .filter(isKnown)
      .map((budget) => (budgetKey(budget) === key ? { ...budget, soft: softFirst, hard: hardFirst } : budget)),
  };
};

export const count = (value: number): string => value.toLocaleString("en-US");

export const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const valueText = (values: number[], units: string[]): string =>
  values.map((value, index) => `${count(value)} ${units[index]}`).join(", ");

export const sameSide = (row: LimitRow, other: LimitRow, side: Side): boolean =>
  String(row[side]) === String(other[side]);

const differing = (row: LimitRow, other: LimitRow): string =>
  SIDES.filter((side) => !sameSide(row, other, side))
    .map((side) => `${side} ${valueText(row[side], row.units)}`)
    .join("; ");

export interface TierLimits {
  preset: ProfileKey;
  presetName: string;
  most: ProfileKey;
  mostName: string;
}

export const TIERS: Record<"Configured" | "Free", TierLimits> = {
  Configured: {
    preset: "configured",
    presetName: "Configured defaults",
    most: "ceiling",
    mostName: "Configured ceiling",
  },
  Free: { preset: "free", presetName: "Free preset", most: "free", mostName: "Free preset" },
};

export interface TenantLimitRow {
  row: LimitRow;
  notes: string[];
  max: LimitRow | undefined;
}

export const tenantRows = (
  limits: LimitsProfile,
  own: OwnLimits,
  deployment: DeploymentLimits,
  { preset, presetName, most, mostName }: TierLimits,
): TenantLimitRow[] => {
  const chosen = rowsOf(own);
  const defaults = rowsOf(deployment[preset]);
  const highest = rowsOf(deployment[most]);
  return rowsOf(limits).map((row) => {
    const sameLimit = ({ key }: LimitRow): boolean => key === row.key;
    const wanted = chosen.find(sameLimit);
    const standard = defaults.find(sameLimit);
    const lowered = wanted === undefined ? "" : differing(wanted, row);
    const original = wanted === undefined || standard === undefined ? "" : differing(standard, row);
    return {
      row,
      notes: [
        ...(lowered === "" ? [] : [`An Owner set ${lowered}. The ${mostName} lowers it.`]),
        ...(original === "" ? [] : [`${capitalised(presetName)}: ${original}`]),
      ],
      max: highest.find(sameLimit),
    };
  });
};

export const wrongNumber = (text: string, side: Side, max: number | null, hard: number): string | null => {
  if (!/^[1-9]\d*$/.test(text)) return "Enter a whole number of 1 or more.";
  if (max !== null && Number(text) > max) return `Enter ${count(max)} or less.`;
  if (side === "soft" && Number(text) > hard) return `Enter ${count(hard)} or less, or raise the hard number too.`;
  return null;
};

export type KnownSignal = Exclude<LimitSignal, { event: "Unrecognised" }>;
export type RateSignal = Extract<KnownSignal, { event: "SoftLimitPassed" }>;
export type WakeSignal = Extract<KnownSignal, { event: "WakeTriggersNearLimit" }>;
export type LimitUse = NonNullable<RateSignal["most"]>;
export type LimitClient = LimitUse["client"];

export const knownSignals = ({ signals = [] }: TenantLimits): KnownSignal[] =>
  signals.filter((signal) => signal.event !== "Unrecognised");

const RATE_NOUNS: Record<RateSignal["limit"], string> = {
  Writes: "writes",
  Reads: "reads",
  WebhookDeliveries: "webhook deliveries",
  HostFrames: "host messages",
  Unrecognised: "requests",
};

const COUNT_NOUNS: Record<RateSignal["limit"], string> = {
  ...RATE_NOUNS,
  WebhookDeliveries: "deliveries",
  HostFrames: "messages",
};

const span = ({ createdAt, since }: RateSignal): string => {
  const seconds = Math.max(1, Math.round((createdAt - since) / 1000));
  if (seconds === 1) return "1 second";
  if (seconds < 120) return `${seconds} seconds`;
  return `${Math.round(seconds / 60)} minutes`;
};

export const nounOf = (signal: KnownSignal): string => {
  if (signal.event === "UsageNearLimit") return USAGE_TITLES[signal.measure].toLowerCase();
  return signal.event === "WakeTriggersNearLimit" ? "wake-up triggers" : RATE_NOUNS[signal.limit];
};

export const amountOf = (signal: KnownSignal): string => {
  if (signal.event === "UsageNearLimit")
    return `${count(signal.used)} ${nounOf(signal)} in one ${signal.window.toLowerCase()}`;
  if (signal.event === "WakeTriggersNearLimit") return `${count(signal.used)} wake-up triggers waiting`;
  return `${count(signal.used)} ${COUNT_NOUNS[signal.limit]} in ${span(signal)}`;
};

export const softLimitOf = (signal: KnownSignal): string => {
  if (signal.event === "WakeTriggersNearLimit")
    return `Soft limit: ${count(signal.soft)}. Hard limit: ${count(signal.hard)}.`;
  if (signal.event === "UsageNearLimit") {
    const window = `per ${signal.window.toLowerCase()}`;
    const hard = `Hard limit: ${count(signal.limit)} ${window}.`;
    return signal.soft === undefined ? hard : `Soft limit: ${count(signal.soft)} ${window}. ${hard}`;
  }
  const atOnce = signal.softBurst === undefined ? "" : `, ${count(signal.softBurst)} at once`;
  return `Soft limit: ${count(signal.softPerMinute)} per minute${atOnce}.`;
};

export const clientOf = (signal: KnownSignal): LimitClient | undefined => {
  if (signal.event === "WakeTriggersNearLimit")
    return signal.scope === "Session" ? { kind: "Session", sessionId: signal.sessionId } : undefined;
  return signal.event === "SoftLimitPassed" && signal.scope === "Client" ? signal.most?.client : undefined;
};

export const CALL_NAMES: Record<string, string | undefined> = {
  "GET /v1/arbiters": "List arbiters",
  "GET /v1/connectors": "List connectors",
  "GET /v1/events": "Read events",
  "GET /v1/harnesses": "List harnesses",
  "GET /v1/hosts": "List hosts",
  "GET /v1/hosts/usage": "Read host usage",
  "GET /v1/metrics/{metric}/series": "Read a metric",
  "GET /v1/metrics/{metric}/turns": "Read the turns of a metric",
  "GET /v1/personas": "List personas",
  "GET /v1/prebuild-configurations": "List prebuild settings",
  "GET /v1/prebuilds": "List prebuilds",
  "GET /v1/secret-sets": "List secret sets",
  "GET /v1/session-statuses": "Read session states",
  "GET /v1/sessions": "List sessions",
  "GET /v1/sessions/{sessionId}": "Read session",
  "GET /v1/sessions/{sessionId}/credential-handovers": "Read credential handovers",
  "GET /v1/sessions/{sessionId}/transcript": "Read transcript",
  "GET /v1/sessions/{sessionId}/turns": "List turns",
  "GET /v1/sessions/{sessionId}/view": "Read session page",
  "GET /v1/subscriptions": "List subscriptions",
  "GET /v1/triggers": "List triggers",
  "GET /v1/turns/{turnId}": "Read turn",
  "GET /v1/whoami": "Check sign-in",
  "GET /v1/whoami/tenants": "List tenants",
  "DELETE /v1/crews/{crewId}": "Delete crew",
  "PATCH /v1/sessions/{sessionId}/tags": "Change session tags",
  "POST /v1/sessions": "Start session",
  "POST /v1/sessions/{sessionId}/archive": "Archive session",
  "POST /v1/sessions/{sessionId}/stop": "Stop session",
  "POST /v1/sessions/{sessionId}/turns": "Send prompt",
  check_run: "Check run",
  push: "Push",
  workflow_job: "Workflow job",
  BoxGone: "Box removed",
  BoxSuspended: "Box suspended",
  SnapshotDone: "Snapshot stored",
  TurnClaim: "Turn claimed",
  TurnComplete: "Turn completed",
  TurnFailed: "Turn failed",
  TurnLines: "Session output",
  TurnRepositoryReady: "Repository ready",
};
