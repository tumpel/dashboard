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

export type DeploymentLimits = Record<ProfileKey, LimitsProfile> & { defaultTier: "Free" | "Configured" };

export type LimitClient =
  | { kind: "Session"; sessionId: string }
  | { kind: "Device"; deviceId: string }
  | { kind: "SignIn"; grantId: string }
  | { kind: "Webhook"; source: string }
  | { kind: "Host"; hostId: string };

export interface LimitedCall {
  call: string;
  used: number;
}

interface LimitUse {
  client: LimitClient;
  calls: LimitedCall[];
}

export type RateSignal = LimitUse & {
  event: "SoftLimitPassed";
  eventId: number;
  createdAt: number;
  scope: "Client" | "Tenant";
  limit: RateKey;
  soft: Rate;
  used: number;
  since: number;
};

export type UsageSignal = {
  event: "UsageNearLimit";
  eventId: number;
  createdAt: number;
  measure: UsageLimit["measure"];
  window: UsageLimit["window"];
  soft: number;
  used: number;
  limit: number;
  resetsAt: string;
  most: LimitUse;
};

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
};

export const CLIENT_NAMES: Record<string, string> = {
  ses_1: "wise owl",
  ses_4: "elegant elephant",
  dev_placeholder01: "thinkpad",
  grt_dashboard: "Dashboard of user@example.com",
  grt_claude: "Claude, signed in by user@example.com",
  hst_placeholder01: "host-a",
};

const STOP_LOOP: RateSignal = {
  event: "SoftLimitPassed",
  eventId: 9107,
  createdAt: NOW - 4 * MINUTE,
  scope: "Client",
  limit: "writes",
  soft: rate(20, 40),
  used: 63,
  since: NOW - 4 * MINUTE - 66 * SECOND,
  client: { kind: "Session", sessionId: "ses_1" },
  calls: [
    { call: "POST /v1/sessions/{sessionId}/stop", used: 51 },
    { call: "POST /v1/sessions/{sessionId}/turns", used: 9 },
    { call: "PATCH /v1/sessions/{sessionId}/tags", used: 3 },
  ],
};

const ARCHIVE_CLICKS: RateSignal = {
  event: "SoftLimitPassed",
  eventId: 9052,
  createdAt: NOW - 3 * HOUR,
  scope: "Client",
  limit: "writes",
  soft: rate(20, 40),
  used: 41,
  since: NOW - 3 * HOUR - 2 * SECOND,
  client: { kind: "SignIn", grantId: "grt_dashboard" },
  calls: [
    { call: "POST /v1/sessions/{sessionId}/archive", used: 40 },
    { call: "POST /v1/sessions", used: 1 },
  ],
};

const READ_SCRIPT: RateSignal = {
  event: "SoftLimitPassed",
  eventId: 8990,
  createdAt: NOW - 7 * HOUR,
  scope: "Client",
  limit: "reads",
  soft: rate(80, 160),
  used: 321,
  since: NOW - 7 * HOUR - 120 * SECOND,
  client: { kind: "Device", deviceId: "dev_placeholder01" },
  calls: [
    { call: "GET /v1/sessions/{sessionId}/transcript", used: 298 },
    { call: "GET /v1/sessions", used: 23 },
  ],
};

const ROWS: UsageSignal = {
  event: "UsageNearLimit",
  eventId: 8911,
  createdAt: NOW - 11 * HOUR,
  measure: "RowsWritten",
  window: "Hour",
  soft: 50_000,
  used: 50_214,
  limit: 3_300_000,
  resetsAt: new Date(NOW - 10.9 * HOUR).toISOString(),
  most: {
    client: { kind: "Session", sessionId: "ses_4" },
    calls: [
      { call: "POST /v1/sessions/{sessionId}/turns", used: 18_420 },
      { call: "PUT /v1/personas/{personaId}", used: 6_105 },
    ],
  },
};

const CHECK_RUNS: RateSignal = {
  event: "SoftLimitPassed",
  eventId: 8874,
  createdAt: NOW - 19 * HOUR,
  scope: "Client",
  limit: "webhookDeliveries",
  soft: rate(160, 340),
  used: 821,
  since: NOW - 19 * HOUR - 180 * SECOND,
  client: { kind: "Webhook", source: "GitHub" },
  calls: [
    { call: "check_run", used: 604 },
    { call: "workflow_job", used: 171 },
    { call: "push", used: 46 },
  ],
};

const HOST_OUTPUT: RateSignal = {
  event: "SoftLimitPassed",
  eventId: 8702,
  createdAt: NOW - 31 * HOUR,
  scope: "Client",
  limit: "hostFrames",
  soft: rate(220, 300),
  used: 337,
  since: NOW - 31 * HOUR - 10 * SECOND,
  client: { kind: "Host", hostId: "hst_placeholder01" },
  calls: [
    { call: "TranscriptChunk", used: 312 },
    { call: "TurnEnded", used: 25 },
  ],
};

export const SIGNALS: LimitSignal[] = [STOP_LOOP, ARCHIVE_CLICKS, READ_SCRIPT, ROWS, CHECK_RUNS, HOST_OUTPUT];

export const TENANT_WIDE_SIGNALS: LimitSignal[] = [
  {
    ...ARCHIVE_CLICKS,
    createdAt: NOW - 4 * MINUTE,
    scope: "Tenant",
    soft: rate(120, 120),
    used: 121,
    since: NOW - 4 * MINUTE - 48 * SECOND,
    calls: [
      { call: "POST /v1/sessions/{sessionId}/archive", used: 96 },
      { call: "POST /v1/sessions", used: 2 },
    ],
  },
];
