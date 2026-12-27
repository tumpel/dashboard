import type { DeploymentLimits, LimitsPatch, TenantLimits, TumpelApi } from "../api/port";
import { type KnownSignal, type LimitClient, type LimitsProfile, type RateSignal, TIERS } from "../limits";

type RateLimit = LimitsProfile["writes"];
type Rate = RateLimit["soft"];
type OwnLimits = NonNullable<TenantLimits["own"]>;

const TENANT_ID = "tnt_placeholder01";
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const rate = (perMinute: number, burst: number): Rate => ({ perMinute, burst });
const both = (soft: Rate, hard: Rate): RateLimit => ({ soft, hard });

const LIMITS = {
  writes: both(rate(20, 40), rate(40, 70)),
  reads: both(rate(50, 100), rate(600, 600)),
  webhookDeliveries: both(rate(160, 340), rate(600, 600)),
  hostFrames: both(rate(220, 300), rate(600, 600)),
  wakeTriggersPerSession: { soft: 18, hard: 30 },
  wakeTriggersPerTenant: { soft: 60, hard: 100 },
};

const HIGHEST = both(rate(600, 600), rate(600, 600));

const DEPLOYMENT_LIMITS: DeploymentLimits = {
  defaultTier: "Configured",
  configured: {
    ...LIMITS,
    usage: [
      { measure: "RowsWritten", window: "Hour", soft: 50_000, hard: 3_300_000 },
      { measure: "RowsRead", window: "Hour", soft: 60_000_000, hard: 100_000_000 },
    ],
  },
  free: {
    ...LIMITS,
    usage: [
      { measure: "Requests", window: "Day", soft: 32_000, hard: 40_000 },
      { measure: "RowsWritten", window: "Day", soft: 64_000, hard: 80_000 },
      { measure: "RowsRead", window: "Day", soft: 3_200_000, hard: 4_000_000 },
    ],
  },
  ceiling: {
    writes: both(rate(120, 120), rate(200, 200)),
    reads: HIGHEST,
    webhookDeliveries: HIGHEST,
    hostFrames: HIGHEST,
    usage: [
      { measure: "RowsWritten", window: "Hour", soft: 3_300_000, hard: 3_300_000 },
      { measure: "RowsRead", window: "Hour", soft: 100_000_000, hard: 100_000_000 },
    ],
    wakeTriggersPerSession: { soft: 60, hard: 60 },
    wakeTriggersPerTenant: { soft: 200, hard: 200 },
  },
};

export const CONFIGURED_OWN: OwnLimits = {
  reads: both(rate(80, 160), rate(600, 600)),
  webhookDeliveries: both(rate(160, 340), rate(900, 900)),
};

export const FREE_OWN: OwnLimits = { writes: both(rate(10, 20), rate(40, 70)) };

const lowered = (wanted: RateLimit, most: RateLimit): RateLimit => {
  const least = (side: "soft" | "hard"): Rate => ({
    perMinute: Math.min(wanted[side].perMinute, most[side].perMinute),
    burst: Math.min(wanted[side].burst, most[side].burst),
  });
  return { soft: least("soft"), hard: least("hard") };
};

export const limitFakes = (
  tier: keyof typeof TIERS,
  initial: OwnLimits,
  signals: KnownSignal[],
): Pick<TumpelApi, "getLimits" | "setLimits" | "getDeploymentLimits" | "patchDeploymentLimits"> => {
  let deployment = DEPLOYMENT_LIMITS;
  let own: OwnLimits = initial;
  const read = (): TenantLimits => {
    const { preset, most } = TIERS[tier];
    const limits: LimitsProfile = { ...deployment[preset], ...own };
    return {
      source: Object.keys(own).length === 0 ? tier : "Custom",
      profile: { writesPerMinute: 40, hostFramesPerMinute: 600, usage: [] },
      limits: {
        ...limits,
        writes: lowered(limits.writes, deployment[most].writes),
        reads: lowered(limits.reads, deployment[most].reads),
        webhookDeliveries: lowered(limits.webhookDeliveries, deployment[most].webhookDeliveries),
        hostFrames: lowered(limits.hostFrames, deployment[most].hostFrames),
      },
      own,
      signals,
    };
  };
  return {
    getLimits: async () => read(),
    setLimits: async (change) => {
      own = "reset" in change ? {} : { ...own, ...change };
      return read();
    },
    getDeploymentLimits: async () => deployment,
    patchDeploymentLimits: async ({ defaultTier = deployment.defaultTier, configured, free, ceiling }) => {
      const merged = (profile: LimitsProfile, patch: LimitsPatch = {}): LimitsProfile => ({ ...profile, ...patch });
      deployment = {
        defaultTier,
        configured: merged(deployment.configured, configured),
        free: merged(deployment.free, free),
        ceiling: merged(deployment.ceiling, ceiling),
      };
      return deployment;
    },
  };
};

const DASHBOARD: LimitClient = { kind: "SignIn", grantId: "grt_dashboard", name: "the tumpel dashboard" };

export const recentSignals = (now: number): KnownSignal[] => [
  {
    event: "SoftLimitPassed",
    tenantId: TENANT_ID,
    eventId: 9107,
    createdAt: now - 4 * MINUTE,
    limit: "Writes",
    scope: "Client",
    softPerMinute: 20,
    softBurst: 40,
    used: 63,
    since: now - 4 * MINUTE - 66 * SECOND,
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
    tenantId: TENANT_ID,
    eventId: 9052,
    createdAt: now - 3 * HOUR,
    limit: "Writes",
    scope: "Client",
    softPerMinute: 20,
    softBurst: 40,
    used: 41,
    since: now - 3 * HOUR - 2 * SECOND,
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
    tenantId: TENANT_ID,
    eventId: 8990,
    createdAt: now - 7 * HOUR,
    limit: "Reads",
    scope: "Client",
    softPerMinute: 80,
    softBurst: 160,
    used: 321,
    since: now - 7 * HOUR - 120 * SECOND,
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
    tenantId: TENANT_ID,
    eventId: 8911,
    createdAt: now - 11 * HOUR,
    measure: "RowsWritten",
    window: "Hour",
    used: 50_214,
    soft: 50_000,
    tier: "Configured",
    limit: 3_300_000,
    resetsAt: new Date(now - 10.9 * HOUR).toISOString(),
  },
  {
    event: "SoftLimitPassed",
    tenantId: TENANT_ID,
    eventId: 8874,
    createdAt: now - 19 * HOUR,
    limit: "WebhookDeliveries",
    scope: "Client",
    softPerMinute: 160,
    softBurst: 340,
    used: 821,
    since: now - 19 * HOUR - 180 * SECOND,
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
    tenantId: TENANT_ID,
    eventId: 8702,
    createdAt: now - 31 * HOUR,
    limit: "HostFrames",
    scope: "Client",
    softPerMinute: 220,
    softBurst: 300,
    used: 337,
    since: now - 31 * HOUR - 10 * SECOND,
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

const tenantWrites = (now: number): RateSignal => ({
  event: "SoftLimitPassed",
  tenantId: TENANT_ID,
  eventId: 9107,
  createdAt: now - 4 * MINUTE,
  limit: "Writes",
  scope: "Tenant",
  softPerMinute: 120,
  used: 121,
  since: now - 4 * MINUTE - 48 * SECOND,
});

export const tenantWideSignals = (now: number): KnownSignal[] => [
  {
    ...tenantWrites(now),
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

export const noClientSignals = (now: number): KnownSignal[] => [tenantWrites(now)];

export const wakeTriggerSignals = (now: number): KnownSignal[] => [
  {
    event: "WakeTriggersNearLimit",
    tenantId: TENANT_ID,
    eventId: 9107,
    createdAt: now - 4 * MINUTE,
    sessionId: "ses_1",
    scope: "Tenant",
    used: 61,
    soft: 60,
    hard: 100,
    holders: [
      { sessionId: "ses_1", used: 17 },
      { sessionId: "5c1e7a90-3b2d-4f6e-9a81-0d4c7b2e6f13", used: 12 },
      { sessionId: "b7b0a2d1-e289-4871-bf74-580468420203", used: 5 },
    ],
  },
  {
    event: "WakeTriggersNearLimit",
    tenantId: TENANT_ID,
    eventId: 9052,
    createdAt: now - 3 * HOUR,
    sessionId: "ses_1",
    scope: "Session",
    used: 19,
    soft: 18,
    hard: 30,
    holders: [{ sessionId: "ses_1", used: 19 }],
  },
];
