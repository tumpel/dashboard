import { NOW } from "./harness";

export interface Rate {
  perMinute: number;
  burst: number;
}

export interface RateLimit {
  soft: Rate;
  hard: Rate;
}

export interface UsageLimit {
  measure: "Requests" | "RowsWritten" | "RowsRead";
  window: "Hour" | "Day";
  soft: number;
  limit: number;
}

export type RateKey = "writes" | "reads" | "webhookDeliveries" | "hostFrames";

export type LimitsProfile = Record<RateKey, RateLimit> & { usage: UsageLimit[] };

export type ProfileKey = "configured" | "free" | "ceiling";

export type DeploymentLimits = Record<ProfileKey, LimitsProfile> & { defaultTier: Tier };

export type Tier = "Free" | "Configured";

export type LimitClient =
  | { kind: "Session"; sessionId: string }
  | { kind: "Device"; deviceId: string; name?: string }
  | { kind: "SignIn"; grantId: string; name?: string }
  | { kind: "Webhook"; source: string }
  | { kind: "Host"; hostId: string };

export interface LimitUse {
  client: LimitClient;
  used: number;
  calls: { call: string; used: number }[];
}

export interface RateSignal {
  event: "SoftLimitPassed";
  eventId: number;
  createdAt: number;
  limit: "Writes" | "Reads" | "WebhookDeliveries" | "HostFrames";
  scope: "Client" | "Tenant";
  softPerMinute: number;
  softBurst?: number;
  used: number;
  since: number;
  most?: LimitUse;
}

export interface UsageSignal {
  event: "UsageNearLimit";
  eventId: number;
  createdAt: number;
  measure: UsageLimit["measure"];
  window: UsageLimit["window"];
  used: number;
  soft?: number;
  limit: number;
  resetsAt: string;
}

export type LimitSignal = RateSignal | UsageSignal;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const rate = (perMinute: number, burst: number): Rate => ({ perMinute, burst });
const both = (soft: Rate, hard: Rate): RateLimit => ({ soft, hard });

const RATES: Record<RateKey, RateLimit> = {
  writes: both(rate(20, 40), rate(40, 70)),
  reads: both(rate(50, 100), rate(600, 600)),
  webhookDeliveries: both(rate(160, 340), rate(600, 600)),
  hostFrames: both(rate(220, 300), rate(600, 600)),
};

const TODAY_AT_MOST = both(rate(600, 600), rate(600, 600));

export const DEPLOYMENT_LIMITS: DeploymentLimits = {
  defaultTier: "Configured",
  configured: {
    ...RATES,
    usage: [
      { measure: "RowsWritten", window: "Hour", soft: 50_000, limit: 3_300_000 },
      { measure: "RowsRead", window: "Hour", soft: 60_000_000, limit: 100_000_000 },
    ],
  },
  free: {
    ...RATES,
    usage: [
      { measure: "Requests", window: "Day", soft: 32_000, limit: 40_000 },
      { measure: "RowsWritten", window: "Day", soft: 64_000, limit: 80_000 },
      { measure: "RowsRead", window: "Day", soft: 3_200_000, limit: 4_000_000 },
    ],
  },
  ceiling: {
    writes: both(rate(120, 120), rate(200, 200)),
    reads: TODAY_AT_MOST,
    webhookDeliveries: TODAY_AT_MOST,
    hostFrames: TODAY_AT_MOST,
    usage: [
      { measure: "RowsWritten", window: "Hour", soft: 3_300_000, limit: 3_300_000 },
      { measure: "RowsRead", window: "Hour", soft: 100_000_000, limit: 100_000_000 },
    ],
  },
};

export const TENANT_LIMITS: LimitsProfile = {
  ...DEPLOYMENT_LIMITS.configured,
  reads: both(rate(80, 160), rate(600, 600)),
  webhookDeliveries: both(rate(160, 340), rate(900, 900)),
};

export const FREE_TENANT_LIMITS: LimitsProfile = {
  ...DEPLOYMENT_LIMITS.free,
  writes: both(rate(10, 20), rate(40, 70)),
};

export const NAMES: Record<string, string> = { ses_1: "wise owl", hst_placeholder01: "host-a" };

export const CALL_NAMES: Record<string, string> = {
  "POST /v1/sessions": "Start session",
  "GET /v1/sessions": "List sessions",
  "POST /v1/sessions/{sessionId}/archive": "Archive session",
  "POST /v1/sessions/{sessionId}/stop": "Stop session",
  "POST /v1/sessions/{sessionId}/turns": "Send prompt",
  "PATCH /v1/sessions/{sessionId}/tags": "Change session tags",
  "GET /v1/sessions/{sessionId}/transcript": "Read transcript",
  check_run: "Check run",
  workflow_job: "Workflow job",
  push: "Push",
  TurnLines: "Session output",
  TurnComplete: "Turn completed",
};

const DASHBOARD: LimitClient = { kind: "SignIn", grantId: "grt_dashboard", name: "the tumpel dashboard" };

export const SIGNALS: LimitSignal[] = [
  {
    event: "SoftLimitPassed",
    eventId: 9107,
    createdAt: NOW - 4 * MINUTE,
    limit: "Writes",
    scope: "Client",
    softPerMinute: 20,
    softBurst: 40,
    used: 63,
    since: NOW - 4 * MINUTE - 66 * SECOND,
    most: {
      client: { kind: "Session", sessionId: "ses_1" },
      used: 63,
      calls: [
        { call: "POST /v1/sessions/{sessionId}/stop", used: 51 },
        { call: "POST /v1/sessions/{sessionId}/turns", used: 9 },
        { call: "PATCH /v1/sessions/{sessionId}/tags", used: 3 },
      ],
    },
  },
  {
    event: "SoftLimitPassed",
    eventId: 9052,
    createdAt: NOW - 3 * HOUR,
    limit: "Writes",
    scope: "Client",
    softPerMinute: 20,
    softBurst: 40,
    used: 41,
    since: NOW - 3 * HOUR - 2 * SECOND,
    most: {
      client: DASHBOARD,
      used: 41,
      calls: [
        { call: "POST /v1/sessions/{sessionId}/archive", used: 40 },
        { call: "POST /v1/sessions", used: 1 },
      ],
    },
  },
  {
    event: "SoftLimitPassed",
    eventId: 8990,
    createdAt: NOW - 7 * HOUR,
    limit: "Reads",
    scope: "Client",
    softPerMinute: 80,
    softBurst: 160,
    used: 321,
    since: NOW - 7 * HOUR - 120 * SECOND,
    most: {
      client: { kind: "Device", deviceId: "dev_placeholder01", name: "thinkpad" },
      used: 321,
      calls: [
        { call: "GET /v1/sessions/{sessionId}/transcript", used: 298 },
        { call: "GET /v1/sessions", used: 23 },
      ],
    },
  },
  {
    event: "UsageNearLimit",
    eventId: 8911,
    createdAt: NOW - 11 * HOUR,
    measure: "RowsWritten",
    window: "Hour",
    used: 50_214,
    soft: 50_000,
    limit: 3_300_000,
    resetsAt: new Date(NOW - 10.9 * HOUR).toISOString(),
  },
  {
    event: "SoftLimitPassed",
    eventId: 8874,
    createdAt: NOW - 19 * HOUR,
    limit: "WebhookDeliveries",
    scope: "Client",
    softPerMinute: 160,
    softBurst: 340,
    used: 821,
    since: NOW - 19 * HOUR - 180 * SECOND,
    most: {
      client: { kind: "Webhook", source: "GitHub" },
      used: 821,
      calls: [
        { call: "check_run", used: 604 },
        { call: "workflow_job", used: 171 },
        { call: "push", used: 46 },
      ],
    },
  },
  {
    event: "SoftLimitPassed",
    eventId: 8702,
    createdAt: NOW - 31 * HOUR,
    limit: "HostFrames",
    scope: "Client",
    softPerMinute: 220,
    softBurst: 300,
    used: 337,
    since: NOW - 31 * HOUR - 10 * SECOND,
    most: {
      client: { kind: "Host", hostId: "hst_placeholder01" },
      used: 337,
      calls: [
        { call: "TurnLines", used: 312 },
        { call: "TurnComplete", used: 25 },
      ],
    },
  },
];

const TENANT_WRITES: RateSignal = {
  event: "SoftLimitPassed",
  eventId: 9107,
  createdAt: NOW - 4 * MINUTE,
  limit: "Writes",
  scope: "Tenant",
  softPerMinute: 120,
  used: 121,
  since: NOW - 4 * MINUTE - 48 * SECOND,
};

export const TENANT_WIDE_SIGNALS: LimitSignal[] = [
  {
    ...TENANT_WRITES,
    most: {
      client: DASHBOARD,
      used: 98,
      calls: [
        { call: "POST /v1/sessions/{sessionId}/archive", used: 96 },
        { call: "POST /v1/sessions", used: 2 },
      ],
    },
  },
];

export const NO_CLIENT_SIGNALS: LimitSignal[] = [TENANT_WRITES];
