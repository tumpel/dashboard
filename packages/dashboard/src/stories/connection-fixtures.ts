import type { ConnectionSummary, GitHubConnection, GitHubInstallation, TumpelApi } from "../api/port";

export type ConnectionOperation = "startGitHubConnection" | "deleteGitHubConnection" | "listConnections";

type ConnectionApi = Pick<TumpelApi, ConnectionOperation>;

const TENANT_ID = "tnt_placeholder01";
const LINKED = Date.parse("2026-11-01T10:14:00+01:00");
export const GITHUB_READY: GitHubConnection = {
  tenantId: TENANT_ID,
  app: { state: "Ready", appSlug: "example" },
};

export const GITHUB_APP_MISSING: GitHubConnection = {
  tenantId: TENANT_ID,
  app: { state: "AppMissing", setupUrl: "https://api.example.com/github/app/setup" },
};

export const GITHUB_INSTALLATIONS: GitHubInstallation[] = [
  {
    installationId: 41_000_001,
    tenantId: TENANT_ID,
    accountLogin: "owner-login",
    accountType: "User",
    status: "Active",
    createdAt: LINKED,
    updatedAt: LINKED,
  },
  {
    installationId: 41_000_002,
    tenantId: TENANT_ID,
    accountLogin: "owner-org",
    accountType: "Organization",
    status: "Active",
    createdAt: LINKED,
    updatedAt: LINKED,
  },
];

export const summaries = (github: ConnectionSummary["state"]): ConnectionSummary[] => [
  github === "Connected"
    ? { kind: "GitHub", state: github, account: "owner-login" }
    : { kind: "GitHub", state: github },
  { kind: "OpenRouter", state: "NotConnected" },
];

export const connectionFakes = (): ConnectionApi => ({
  startGitHubConnection: async () => ({
    installUrl: "https://github.com/apps/example/installations/new?state=placeholder",
    expiresAt: "2026-11-15T15:02:11+01:00",
  }),
  listConnections: async () => summaries("Connected"),
  deleteGitHubConnection: async (_installationId: number) => undefined,
});
