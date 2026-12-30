import { ClaudeSetupMemberSchema, PersonaFileSchema, SecretKeySchema } from "@tumpel/schemas";
import { z } from "zod";
import type {
  HarnessCatalogEntry,
  Host,
  HostPatch,
  KnownPersona,
  KnownSecretSet,
  Persona,
  PersonaSummary,
  ReportedHostUsage,
  SecretKey,
  SecretSet,
  Session,
  SessionSummary,
  TurnSummary,
} from "./api/port";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import { HARNESS_LABELS } from "./catalog.ts";
import { type CredentialProblem, checkCredential, credentialProblem, knownKeys } from "./credentials.ts";
import { titleOf } from "./preview-contract.ts";
import { overlaps } from "./secret-wizard.ts";

export const wholeNumberOf = (text: string, schema: z.ZodType<number>): number | null => {
  if (!/^\d+$/.test(text)) return null;
  const parsed = schema.safeParse(Number(text));
  return parsed.success ? parsed.data : null;
};

export const HOST_STATES = ["Online", "Offline", "Enrolled", "Revoked"] as const;
export const SESSION_STATES = [
  "Queued",
  "Starting",
  "Idle",
  "Running",
  "Stopping",
  "Suspended",
  "Stopped",
  "Failed",
  "Archived",
] as const;
export const activeHost = (hosts: readonly Host[]): Host | undefined => hosts.find((host) => host.state !== "Revoked");

export const queuedStartFailed = (session: SessionSummary): boolean =>
  session.state === "Queued" && session.lastTurnState === "Failed";

export const freeSlots = (usage: ReportedHostUsage): number => Math.max(0, usage.boxCapacity - usage.boxesRunning);

export const countBy = <T, K extends string>(items: readonly T[], keyOf: (item: T) => K): Map<K, number> => {
  const counts = new Map<K, number>();
  for (const item of items) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
  return counts;
};

export interface SlotTotals {
  capacity: number;
  running: number;
  free: number;
  reporting: number;
}

export const slotTotals = (usage: readonly ReportedHostUsage[]): SlotTotals =>
  usage.reduce<SlotTotals>(
    (totals, row) => ({
      capacity: totals.capacity + row.boxCapacity,
      running: totals.running + row.boxesRunning,
      free: totals.free + freeSlots(row),
      reporting: totals.reporting + 1,
    }),
    { capacity: 0, running: 0, free: 0, reporting: 0 },
  );

export const usageByHost = (usage: readonly ReportedHostUsage[]): Map<string, ReportedHostUsage> =>
  new Map(usage.map((row) => [row.hostId, row]));

export const hostName = (hosts: readonly Host[], hostId: string): string =>
  hosts.find((host) => host.hostId === hostId)?.name ?? hostId;

export const turnStateLabel = (state: TurnSummary["state"]): string =>
  state === "Unrecognised" ? UNRECOGNISED_LABEL : state;

export const turnListLabel = (turn: TurnSummary): string =>
  turn.state === "Failed" && turn.reason === "Evicted" ? "Evicted" : turnStateLabel(turn.state);

export const sessionHostId = (session: SessionSummary): string | undefined =>
  "hostId" in session && typeof session.hostId === "string" ? session.hostId : undefined;

const RELATIVE_TIME = new Intl.RelativeTimeFormat("en", { style: "short", numeric: "auto" });

export const relativeTime = (epochMs: number, now: number): string => {
  const minutes = Math.round((epochMs - now) / 60_000);
  if (Math.abs(minutes) < 1) return "now";
  if (Math.abs(minutes) < 60) return RELATIVE_TIME.format(minutes, "minute");
  if (Math.abs(minutes) < 24 * 60) return RELATIVE_TIME.format(Math.round(minutes / 60), "hour");
  return RELATIVE_TIME.format(Math.round(minutes / (24 * 60)), "day");
};

export const formatTime = (epochMs: number): string => {
  const date = new Date(epochMs);
  const pad = (value: number): string => String(value).padStart(2, "0");
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
};

const pad = (value: number): string => String(value).padStart(2, "0");

export const toLocalInput = (iso: string): string => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const offsetIsoAt = (epochMs: number): string => {
  const offset = -new Date(epochMs).getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  return `${toLocalInput(new Date(epochMs).toISOString())}:00${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
};

export const offsetIsosOf = (local: string): string[] => {
  const asUtc = Date.parse(`${local}:00Z`);
  if (Number.isNaN(asUtc)) return [];
  const offsets = new Set(
    [asUtc - 86_400_000, asUtc, asUtc + 86_400_000].map((at) => new Date(at).getTimezoneOffset()),
  );
  return [...offsets]
    .map((offset) => asUtc + offset * 60_000)
    .filter((epochMs) => toLocalInput(new Date(epochMs).toISOString()) === local)
    .sort((left, right) => left - right)
    .map(offsetIsoAt);
};

export const formatKib = (bytes: number): string => `${Math.ceil(bytes / 1024)} KiB`;

export const expiryDate = (expiresAt: string): string => expiresAt.slice(0, 10);

export const credentialExpiry = (key: SecretKey): string | undefined =>
  key.kind === "SubscriptionToken" || key.kind === "CredentialFile" ? key.expiresAt : undefined;

export const soonestExpiry = (keys: readonly SecretKey[]): string | undefined =>
  keys
    .flatMap((key) => {
      const expiry = credentialExpiry(key);
      return expiry === undefined ? [] : [expiry];
    })
    .sort((left, right) => Date.parse(left) - Date.parse(right))[0];

export const formatMib = (mib: number): string => `${mib.toLocaleString("en-GB").replace(/,/g, "\u00a0")}\u00a0MiB`;

export const repositoryLabel = (repository: string): string =>
  repository.replace(/^https?:\/\/(www\.)?github\.com\//, "").replace(/\.git$/, "");

export const personaName = (personas: readonly PersonaSummary[], personaId: string): string =>
  personas.find((persona) => persona.personaId === personaId)?.name ?? personaId;

export const DELETED_PERSONA = "Deleted persona";

export const recordedPersonaName = (personas: readonly PersonaSummary[], personaId: string): string =>
  personas.find((persona) => persona.personaId === personaId)?.name ?? DELETED_PERSONA;

export const knownPersona = (persona: Persona): KnownPersona | null => {
  const files = z.array(PersonaFileSchema).safeParse(persona.files);
  return files.success ? { ...persona, files: files.data } : null;
};

export const knownSecretSet = (secretSet: SecretSet): KnownSecretSet | null => {
  const keys = z.array(SecretKeySchema).safeParse(secretSet.keys);
  return keys.success ? { ...secretSet, keys: keys.data } : null;
};

export const SECRET_KIND_NAMES: Record<SecretKey["kind"], string> = {
  Variable: "Variable",
  ApiKey: "API key",
  SubscriptionToken: "Subscription token",
  CredentialFile: "Login file",
  Unrecognised: UNRECOGNISED_LABEL,
};

export const formatDate = (epochMs: number): string => formatTime(epochMs).slice(0, 10);

export const formatMinute = (epochMs: number): string => formatTime(epochMs).slice(0, 16);

export const mcpUrl = (apiOrigin: string): string => `${apiOrigin}/mcp`;

export interface AdmissionBudget {
  applied: boolean;
  budgetMib: number;
}

export interface AdmissionBudgets {
  memory: AdmissionBudget;
  disk: AdmissionBudget;
}

type ProjectedHost = Extract<Host, { presence: "Online" | "Degraded" }>;

const admissionBudget = (budgetMib: number, percent: number, applied: boolean): AdmissionBudget => {
  if (!applied) return { applied, budgetMib };
  return { applied, budgetMib: Math.floor((budgetMib * (100 + percent)) / 100) };
};

export const admissionBudgets = (
  host: Pick<
    ProjectedHost,
    "memoryOversubscriptionPercent" | "diskOversubscriptionPercent" | "negotiatedChannelProtocol" | "usage"
  >,
): AdmissionBudgets => ({
  memory: admissionBudget(
    host.usage.memoryBudgetMib,
    host.memoryOversubscriptionPercent,
    host.negotiatedChannelProtocol >= 43,
  ),
  disk: admissionBudget(
    host.usage.diskBudgetMib,
    host.diskOversubscriptionPercent,
    host.negotiatedChannelProtocol >= 44,
  ),
});

export const boxesThatFit = (budget: AdmissionBudget, heldMib: number, boxMib: number): number =>
  Math.max(0, Math.floor((budget.budgetMib - heldMib) / boxMib));

type HostPolicy = Pick<Host, "name" | "memoryOversubscriptionPercent" | "diskOversubscriptionPercent">;

export const hostPatchOf = (stored: HostPolicy, draft: HostPolicy): HostPatch => ({
  ...(draft.name === stored.name ? {} : { name: draft.name }),
  ...(draft.memoryOversubscriptionPercent === stored.memoryOversubscriptionPercent
    ? {}
    : { memoryOversubscriptionPercent: draft.memoryOversubscriptionPercent }),
  ...(draft.diskOversubscriptionPercent === stored.diskOversubscriptionPercent
    ? {}
    : { diskOversubscriptionPercent: draft.diskOversubscriptionPercent }),
});

export const sessionLabel = (session: Pick<Session, "sessionId" | "name" | "origin">): string => {
  const { origin, name, sessionId } = session;
  return titleOf(session) ?? (origin.kind === "Issue" ? origin.title : (name ?? sessionId));
};

export const secondName = (session: Pick<Session, "sessionId" | "name" | "origin">): string | undefined =>
  session.name === sessionLabel(session) ? undefined : session.name;

export const BUSY: ReadonlySet<Session["state"]> = new Set(["Queued", "Starting", "Running", "Stopping"]);

export const takesPrompts = (session: SessionSummary): boolean =>
  !["Archived", "Failed", "Unrecognised"].includes(session.state) && !queuedStartFailed(session);

export const lastTurnFailed = (session: SessionSummary): boolean =>
  session.lastTurn.state === "Failed" && session.lastTurn.reason !== "Cancelled" && session.state !== "Failed";

const FAILURE_LABELS: Record<string, string> = {
  TurnTimedOut: "Ran out of time",
  HarnessOutOfMemory: "Ran out of memory",
  Evicted: "Host ran short of memory",
};

export const failureLabel = ({ lastTurn }: SessionSummary): string =>
  (lastTurn.state === "Failed" && FAILURE_LABELS[lastTurn.reason]) || "Last turn failed";

export type PersonaReadiness =
  | { kind: "Ready"; persona: PersonaSummary; secretSet: SecretSet; expiresAt: string | null }
  | { kind: "Refused"; persona: PersonaSummary; secretSet: SecretSet; problem: CredentialProblem }
  | { kind: "Missing" };

export const readyPersona = (
  personas: readonly PersonaSummary[],
  sets: readonly SecretSet[],
  catalog: readonly HarnessCatalogEntry[],
  now: number,
): PersonaReadiness => {
  let refused: PersonaReadiness = { kind: "Missing" };
  for (const persona of personas) {
    const held = sets.filter((set) => persona.secretSetIds.includes(set.secretSetId));
    const entry = catalog.find((each) => each.harness === persona.harness);
    const first = held.find((set) => set.secretSetId === persona.secretSetId);
    if (first === undefined || entry === undefined) continue;
    const checked = checkCredential(entry.credentials, held.flatMap(knownKeys), now);
    const secretSet = held.find((set) => checked.kind !== "NoCredential" && set.keys.includes(checked.key)) ?? first;
    if (checked.kind === "Usable") {
      const { key } = checked;
      return {
        kind: "Ready",
        persona,
        secretSet,
        expiresAt: key.kind === "SubscriptionToken" ? key.expiresAt : null,
      };
    }
    if (refused.kind === "Missing") {
      const problem = credentialProblem(
        checked,
        `persona ${persona.name}`,
        HARNESS_LABELS[persona.harness],
        "start a session",
      );
      refused = { kind: "Refused", persona, secretSet, problem };
    }
  }
  return refused;
};

export const CLAUDE_TOKEN = ClaudeSetupMemberSchema.enum.CLAUDE_CODE_OAUTH_TOKEN;
export const GITHUB_TOKEN = "GITHUB_TOKEN";
const SETUP_PERSONA = "Default";

export const setupTarget = (
  personas: readonly PersonaSummary[],
  sets: readonly SecretSet[],
  catalog: readonly HarnessCatalogEntry[],
  now: number,
): (Extract<PersonaReadiness, { kind: "Refused" }> & { gitHubTokenElsewhere: boolean }) | null => {
  const persona = personas.find(({ name }) => name === SETUP_PERSONA) ?? personas[0];
  if (persona?.harness !== "ClaudeCode") return null;
  const checked = readyPersona([persona], sets, catalog, now);
  if (checked.kind !== "Refused") return null;
  const others = sets.filter((set) => set !== checked.secretSet && persona.secretSetIds.includes(set.secretSetId));
  const heldElsewhere = (secret: Parameters<typeof overlaps>[1]) =>
    others.some((set) => knownKeys(set).some((key) => overlaps(key, secret)));
  if (heldElsewhere({ name: CLAUDE_TOKEN, provider: "Anthropic" })) return null;
  return { ...checked, gitHubTokenElsewhere: heldElsewhere({ name: GITHUB_TOKEN }) };
};
