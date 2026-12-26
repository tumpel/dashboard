import type { Arbiter, Device, Host, Invitation, Member, PersonaSummary, SecretKey, SecretSet } from "../../api/port";
import type { HostRow } from "../../screens/hosts-list";
import type { PersonaRow } from "../../screens/personas-list";
import { ARBITERS, HOSTS, NOW, PERSONAS, SECRET_SETS, USAGE } from "../harness";
import { DEVICES, INVITATIONS, MEMBERS } from "../member-fixtures";
import { ACTIVE, FAILED, FAILING, INACTIVE, PENDING } from "../prebuild-fixtures";
import { personaSummary } from "../summaries";
import { SCHEDULES, TRIGGERS } from "../trigger-fixtures";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const first = <T>(items: readonly T[]): T => {
  const [item] = items;
  if (item === undefined) throw new Error("The design needs a fixture to copy");
  return item;
};

const hashOf = (text: string): number => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7);
const agoOf = (index: number, name: string): number => NOW - index * 2 * DAY - (hashOf(name) % 20) * HOUR;

const SET_NAMES = [
  "Anthropic team",
  "Anthropic spare",
  "Codex sign-in",
  "Mistral key",
  "OpenRouter",
  "Gemini key",
  "npm registry",
  "Search API",
  "Maps API",
  "Mail sender",
  "Payments sandbox",
  "Docs site deploy",
];

const VARIABLES = ["NPM_TOKEN", "SEARCH_API_KEY", "MAPS_API_KEY", "MAIL_TOKEN", "PAYMENTS_KEY", "DEPLOY_TOKEN"];

export const SETS: SecretSet[] = SET_NAMES.map((name, index) => {
  const base = SECRET_SETS[index % SECRET_SETS.length] ?? first(SECRET_SETS);
  const extra: SecretKey = {
    kind: "Variable",
    name: VARIABLES[index % VARIABLES.length] ?? "TOKEN",
    updatedAt: agoOf(index, name),
  };
  return {
    ...base,
    secretSetId: `sst_design${index}`,
    name,
    keys: [...base.keys, extra],
    createdAt: agoOf(index, name),
    updatedAt: agoOf(index, name),
  };
});

const PERSONA_NAMES: [string, PersonaSummary["harness"]][] = [
  ["ticket-worker", "ClaudeCode"],
  ["code-reviewer", "Codex"],
  ["docs-writer", "ClaudeCode"],
  ["release-manager", "ClaudeCode"],
  ["test-fixer", "OpenCode"],
  ["security-reviewer", "Codex"],
  ["design-reviewer", "ClaudeCode"],
  ["data-cleaner", "PiDev"],
  ["translator", "MistralAgent"],
  ["changelog-writer", "MistralAgent"],
  ["dependency-updater", "OpenCode"],
  ["incident-helper", "ClaudeCode"],
  ["api-designer", "ClaudeCode"],
  ["mobile-builder", "Gemini"],
  ["frontend-builder", "ClaudeCode"],
  ["backend-builder", "Codex"],
  ["migration-helper", "Codex"],
  ["performance-tuner", "ClaudeCode"],
  ["accessibility-reviewer", "Gemini"],
  ["support-answerer", "MistralAgent"],
  ["research-assistant", "PiDev"],
  ["log-reader", "OpenCode"],
  ["cost-watcher", "PiDev"],
  ["schema-keeper", "Codex"],
  ["story-writer", "ClaudeCode"],
  ["plan-reviewer", "Codex"],
  ["onboarding-guide", "MistralAgent"],
  ["bug-hunter", "ClaudeCode"],
  ["flaky-test-finder", "OpenCode"],
  ["infra-builder", "Antigravity"],
  ["prototype-builder", "Gemini"],
  ["copy-editor", "MistralAgent"],
  ["merge-helper", "Antigravity"],
  ["foreman", "ClaudeCode"],
  ["night-foreman", "ClaudeCode"],
];

export const PERSONA_ROWS: PersonaRow[] = PERSONA_NAMES.map(([name, harness], index) => {
  const base = PERSONAS[index % PERSONAS.length] ?? first(PERSONAS);
  const start = hashOf(name) % SETS.length;
  const secretSets = [...SETS, ...SETS].slice(start, start + 1 + (hashOf(name) % 3));
  const persona: PersonaSummary = {
    ...personaSummary(base),
    personaId: `prs_design${index}`,
    name,
    harness,
    secretSetId: first(secretSets).secretSetId,
    secretSetIds: secretSets.map(({ secretSetId }) => secretSetId),
    createdAt: agoOf(index, name),
    updatedAt: agoOf(index, name),
  };
  return { persona, secretSets };
});

export const HOST_ROWS: HostRow[] = (
  [
    ["attic", "Online", ["home"]],
    ["basement", "Online", ["home", "gpu"]],
    ["build-1", "Online", ["build"]],
    ["build-2", "Online", ["build"]],
    ["build-3", "Offline", ["build"]],
    ["office", "Online", ["office"]],
    ["office-spare", "Offline", ["office"]],
    ["lab-arm", "Online", ["arm"]],
    ["lab-big", "Online", ["gpu", "large"]],
    ["old-laptop", "Revoked", []],
    ["new-laptop", "Enrolled", []],
  ] satisfies [string, Host["state"], string[]][]
).map(([name, state, labels], index) => {
  const base = HOSTS.find((host) => host.state === state) ?? first(HOSTS);
  return {
    host: { ...base, hostId: `hst_design${index}`, name, labels, createdAt: agoOf(index, name) },
    usage: USAGE[index % USAGE.length],
  };
});

const TRIGGER_NAMES: [string, string][] = [
  ["review-after-merge", "trg_placeholder01"],
  ["morning-report", "trg_placeholder07"],
  ["work-on-label", "trg_placeholder03"],
  ["agent-review", "trg_placeholder02"],
  ["release-check", "trg_placeholder08"],
  ["wake-on-checks", "trg_placeholder04"],
  ["scrape-on-request", "trg_placeholder05"],
  ["usage-reset", "trg_placeholder10"],
  ["wake-on-answer", "trg_placeholder06"],
  ["triage-bugs", "trg_placeholder03"],
  ["weekday-costs", "trg_placeholder07"],
  ["docs-after-merge", "trg_placeholder01"],
];

const madeUpTriggers = new Map([...SCHEDULES, ...TRIGGERS].map((trigger) => [trigger.triggerId, trigger]));

export const TRIGGER_ROWS = TRIGGER_NAMES.map(([name, copied], index) => ({
  ...(madeUpTriggers.get(copied) ?? first(TRIGGERS)),
  triggerId: `trg_design${index}`,
  name,
  personaId: PERSONA_ROWS[(index * 3) % PERSONA_ROWS.length]?.persona.personaId ?? "",
  createdAt: agoOf(index, name),
  updatedAt: agoOf(index, name),
}));

export const LAST_RUNS = new Map(
  TRIGGER_ROWS.map(({ triggerId, name }, index) => [
    triggerId,
    index % 5 === 4 ? null : NOW - (hashOf(name) % 90) * HOUR,
  ]),
);

export const ARBITER_ROWS = ["pick-a-reviewer", "pick-a-builder", "size-of-a-task"].map((name, index) => {
  const arbiter: Arbiter = {
    ...first(ARBITERS),
    arbiterId: `arb_design${index}`,
    name,
    updatedAt: agoOf(index, name),
    createdAt: agoOf(index, name),
  };
  return { arbiter, secretSetName: "OpenRouter" };
});

export const MEMBER_ROWS: Member[] = [
  "anna",
  "bram",
  "chen",
  "dewi",
  "emre",
  "fleur",
  "gijs",
  "hana",
  "ines",
  "joris",
  "kim",
].map((name, index) => ({
  ...first(MEMBERS),
  principalId: `prn_design${index}`,
  email: `${name}@example.com`,
  role: index < 2 ? "Owner" : "Member",
  createdAt: agoOf(index, name),
}));

export const INVITATION_ROWS: Invitation[] = ["lars", "mila", "noor"].map((name, index) => ({
  ...first(INVITATIONS),
  invitationId: `inv_design${index}`,
  email: `${name}@example.com`,
  createdAt: NOW - index * DAY,
  expiresAt: new Date(NOW + (7 - index) * DAY).toISOString(),
}));

export const DEVICE_ROWS: Device[] = ["work laptop", "phone", "build box", "home desktop"].map((name, index) => ({
  ...first(DEVICES),
  deviceId: `dev_design${index}`,
  name,
  createdAt: agoOf(index * 3, name),
  lastUsedAt: NOW - hashOf(name) * 60_000,
}));

export const REPOSITORIES = [
  ACTIVE,
  PENDING,
  INACTIVE,
  FAILING,
  FAILED,
  ...["owner/api", "owner/design-tokens", "owner/mobile-app", "owner/search", "owner/billing", "owner/website"].map(
    (repository) => ({
      ...ACTIVE,
      prebuildConfigurationId: `pbc_${repository}`,
      repository: `https://github.com/${repository}`,
    }),
  ),
].map((configuration, index) => ({
  tenantId: "tnt_placeholder01",
  configuration: {
    ...configuration,
    createdAt: NOW - index * 3 * DAY,
    updatedAt: agoOf(index, configuration.repository),
  },
  newestBuildAt:
    configuration === PENDING ? null : new Date(NOW - hashOf(configuration.repository) * 60_000).toISOString(),
}));
