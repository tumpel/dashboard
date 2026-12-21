import type { paths } from "@tumpel/openapi/paths";
import { decode } from "@tumpel/schemas";
import type { paths as V84Paths } from "@tumpel/v84-openapi/paths";
import { decode as decodeV84 } from "@tumpel/v84-schemas";
import type { paths as V87Paths } from "@tumpel/v87-openapi/paths";
import { decode as decodeV87 } from "@tumpel/v87-schemas";
import type { paths as V90Paths } from "@tumpel/v90-openapi/paths";
import createClient from "openapi-fetch";
import type { ZodError } from "zod";
import type { TokenLookup } from "../auth/oauth";
import { followEvents } from "./event-tab.ts";
import {
  ApiFailure,
  type Decoded,
  type DecodeKey,
  type PersonaFileUpload,
  SESSION_PAGE_SIZE,
  type SessionPage,
  type TumpelApi,
} from "./port.ts";

type Sent = { data?: unknown; error?: unknown; response: Response };
type V90PrebuildPath = "/v1/prebuilds" | "/v1/prebuilds/latest";
type DashboardPaths = {
  [Path in keyof paths]: Path extends V90PrebuildPath
    ? Omit<paths[Path], "get"> & Pick<V90Paths[Path], "get">
    : Path extends "/v1/secret-sets"
      ? Omit<paths[Path], "get"> & Pick<V84Paths[Path], "get">
      : Path extends "/v1/sessions"
        ? Omit<paths[Path], "get"> & Pick<V87Paths[Path], "get">
        : paths[Path];
};
type DecodeResult<T> = { success: true; data: T; unrecognised: unknown[] } | { success: false; error: ZodError };

const REQUEST_LIMIT_MS = 15_000;
const MISTRAL_SIGN_IN_LIMIT_MS = 45_000;

const limitedFetch =
  (limitMs: number) =>
  (request: Request): Promise<Response> =>
    fetch(request, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(limitMs)]) });

const timedOut = (error: unknown): boolean => error instanceof DOMException && error.name === "TimeoutError";

const outOfStep = (operation: string, paths: readonly string[]): ApiFailure =>
  new ApiFailure({
    kind: "OutOfStep",
    operation,
    detail: `The ${operation} answer does not match what this dashboard expects at ${[...new Set(paths)].join(", ")}.`,
  });

type ProblemKey = "ProblemSchema" | "EventProblemSchema";

const answered = async (
  operation: string,
  sent: Promise<Sent>,
  notify: (unrecognised: unknown[]) => void,
  problemKey: ProblemKey = "ProblemSchema",
  limitMs: number = REQUEST_LIMIT_MS,
): Promise<unknown> => {
  const answer = await sent.catch((error: unknown) => {
    if (error instanceof ApiFailure) throw error;
    if (timedOut(error)) {
      throw new ApiFailure({
        kind: "Unreachable",
        detail: `${operation} got no answer within ${limitMs / 1000} seconds.`,
      });
    }
    throw new ApiFailure({ kind: "Unreachable", detail: `${operation} got no response from the control plane.` });
  });
  if (answer.response.ok) return answer.data;
  const problem = decode(problemKey, answer.error);
  if (problem.success) {
    if (problem.unrecognised.length > 0) notify(problem.unrecognised);
    throw new ApiFailure({ kind: "Problem", status: answer.response.status, problem: problem.data });
  }
  throw new ApiFailure({
    kind: "Unexpected",
    status: answer.response.status,
    detail: `${operation} answered ${answer.response.status} and did not say why.`,
  });
};

const isPage = (data: unknown): data is { items: unknown[]; nextCursor: string | null } =>
  typeof data === "object" &&
  data !== null &&
  "items" in data &&
  Array.isArray(data.items) &&
  "nextCursor" in data &&
  (data.nextCursor === null || typeof data.nextCursor === "string");

const settling = (notify: (unrecognised: unknown[]) => void) => {
  const decoded = <T>(operation: string, result: DecodeResult<T>): T => {
    if (!result.success)
      throw outOfStep(
        operation,
        result.error.issues.map((issue) => issue.path.join(".") || "the body"),
      );
    if (result.unrecognised.length > 0) notify(result.unrecognised);
    return result.data;
  };
  const decodeList = <K extends DecodeKey>(operation: string, key: K, data: unknown): Decoded<K>[] => {
    if (!Array.isArray(data)) throw outOfStep(operation, ["the body"]);
    const results = data.map((item) => decode(key, item));
    const paths = results.flatMap((result, index) =>
      result.success ? [] : result.error.issues.map((issue) => [index, ...issue.path].join(".")),
    );
    if (paths.length > 0) throw outOfStep(operation, paths);
    const unrecognised = results.flatMap((result) => (result.success ? result.unrecognised : []));
    if (unrecognised.length > 0) notify(unrecognised);
    return results.flatMap((result) => (result.success ? [result.data] : []));
  };
  return {
    settle: async <K extends DecodeKey>(
      operation: string,
      key: K,
      sent: Promise<Sent>,
      problemKey?: ProblemKey,
      limitMs?: number,
    ): Promise<Decoded<K>> =>
      decoded(operation, decode(key, await answered(operation, sent, notify, problemKey, limitMs))),
    settleList: async <K extends DecodeKey>(
      operation: string,
      key: K,
      request: (after?: string) => Promise<Sent>,
    ): Promise<Decoded<K>[]> => {
      const items: Decoded<K>[] = [];
      let after: string | undefined;
      do {
        const data = await answered(operation, request(after), notify);
        if (after === undefined && Array.isArray(data)) return decodeList(operation, key, data);
        if (!isPage(data)) throw outOfStep(operation, ["the body"]);
        items.push(...decodeList(operation, key, data.items));
        after = data.nextCursor ?? undefined;
      } while (after !== undefined);
      return items;
    },
    settleSessionPage: async (sent: Promise<Sent>): Promise<SessionPage> => {
      const operation = "Sessions_list";
      const data = await answered(operation, sent, notify);
      if (!Array.isArray(data)) return decoded(operation, decodeV87("SessionPageSchema", data));
      const page = decoded(operation, decodeV87("SessionPageSchema", { items: data, nextCursor: null }));
      const last = page.items.at(-1);
      if (page.items.length === SESSION_PAGE_SIZE && last !== undefined)
        page.nextCursor = `${last.updatedAt}:${last.sessionId}`;
      return page;
    },
    settlePages: async <K extends "PrebuildSchema" | "SecretSetSchema">(
      operation: string,
      legacyKey: K,
      decodePage: (data: unknown) => DecodeResult<{ items: Decoded<K>[]; nextCursor: string | null }>,
      request: (after?: string) => Promise<Sent>,
    ): Promise<Decoded<K>[]> => {
      const items: Decoded<K>[] = [];
      let after: string | undefined;
      do {
        const data = await answered(operation, request(after), notify);
        if (after === undefined && Array.isArray(data)) return decodeList(operation, legacyKey, data);
        const page = decoded(operation, decodePage(data));
        items.push(...page.items);
        after = page.nextCursor ?? undefined;
      } while (after !== undefined);
      return items;
    },
    settleEmpty: (operation: string, sent: Promise<Sent>): Promise<void> =>
      answered(operation, sent, notify).then(() => undefined),
  };
};

const putBytes = async (upload: PersonaFileUpload, path: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> => {
  const answer = await fetch(upload.uploadUrl, { method: "PUT", body: bytes }).catch(() => null);
  if (answer === null) {
    throw new ApiFailure({
      kind: "Unreachable",
      detail: `The upload of ${path} got no response from the file store.`,
    });
  }
  if (answer.ok) return;
  throw new ApiFailure({
    kind: "Unexpected",
    status: answer.status,
    detail: `The file store answered ${answer.status} to the upload of ${path}. The persona is unchanged.`,
  });
};

const getBytes = async (url: string, path: string): Promise<Blob> => {
  const answer = await fetch(url).catch(() => null);
  if (answer === null) {
    throw new ApiFailure({
      kind: "Unreachable",
      detail: `The download of ${path} got no response from the file store.`,
    });
  }
  if (answer.ok) return answer.blob();
  throw new ApiFailure({
    kind: "Unexpected",
    status: answer.status,
    detail: `The file store answered ${answer.status} to the download of ${path}.`,
  });
};

const notSignedIn = (tenantId: string): ApiFailure =>
  new ApiFailure({
    kind: "Problem",
    status: 401,
    problem: {
      code: "SignedOut",
      title: "Not signed in",
      detail: `This browser holds no sign-in for tenant ${tenantId}, or it ended.`,
      fix: "Sign in again.",
    },
  });

export const createHttpApi = (
  apiOrigin: string,
  tenantId: string,
  accessToken: (tenantId: string) => Promise<TokenLookup>,
  notify: (unrecognised: unknown[]) => void,
): TumpelApi => {
  const { settle, settleList, settleSessionPage, settlePages, settleEmpty } = settling(notify);
  const client = createClient<DashboardPaths>({
    baseUrl: apiOrigin,
    fetch: limitedFetch(REQUEST_LIMIT_MS),
  });
  client.use({
    async onRequest({ request }) {
      const lookup = await accessToken(tenantId);
      if (lookup.kind === "None") throw notSignedIn(tenantId);
      if (lookup.kind === "Failed") throw new ApiFailure(lookup.failure);
      request.headers.set("authorization", `Bearer ${lookup.token}`);
      return request;
    },
  });
  return {
    whoami: () => settle("Identity_whoami", "WhoamiSchema", client.GET("/v1/whoami")),
    listHosts: () =>
      settleList("Hosts_list", "HostSchema", (after) => client.GET("/v1/hosts", { params: { query: { after } } })),
    listHostUsage: () =>
      settleList("Hosts_listUsage", "ReportedHostUsageSchema", (after) =>
        client.GET("/v1/hosts/usage", { params: { query: { after } } }),
      ),
    getHost: (hostId) =>
      settle("Hosts_get", "HostSchema", client.GET("/v1/hosts/{hostId}", { params: { path: { hostId } } })),
    patchHost: (hostId, body) =>
      settle("Hosts_patch", "HostSchema", client.PATCH("/v1/hosts/{hostId}", { params: { path: { hostId } }, body })),
    revokeHost: (hostId) =>
      settle("Hosts_revoke", "HostSchema", client.POST("/v1/hosts/{hostId}/revoke", { params: { path: { hostId } } })),
    removeHost: (hostId) =>
      settleEmpty("Hosts_remove", client.DELETE("/v1/hosts/{hostId}", { params: { path: { hostId } } })),
    mintEnrolmentToken: (expiresInSeconds) =>
      settle(
        "EnrolmentTokens_mint",
        "MintedEnrolmentTokenSchema",
        client.POST("/v1/enrolment-tokens", { body: { expiresInSeconds } }),
      ),
    listSessions: ({ after, ...query }) =>
      settleSessionPage(
        client.GET("/v1/sessions", {
          params: { query: { ...query, order: "UpdatedDescending", limit: SESSION_PAGE_SIZE, after } },
        }),
      ),
    getSession: (sessionId) =>
      settle(
        "Sessions_get",
        "SessionSchema",
        client.GET("/v1/sessions/{sessionId}", { params: { path: { sessionId } } }),
      ),
    startSession: (body) => settle("Sessions_start", "StartedSessionSchema", client.POST("/v1/sessions", { body })),
    startSessionFromIssue: (body) =>
      settle(
        "Sessions_startFromIssue",
        "StartedSessionFromIssueSchema",
        client.POST("/v1/sessions/from-issue", { body }),
      ),
    stopSession: (sessionId, cancelTurn) =>
      settle(
        "Sessions_stop",
        "SessionSchema",
        client.POST("/v1/sessions/{sessionId}/stop", {
          params: { path: { sessionId }, query: cancelTurn ? { cancelTurn } : {} },
        }),
      ),
    archiveSession: (sessionId) =>
      settle(
        "Sessions_archive",
        "SessionSchema",
        client.POST("/v1/sessions/{sessionId}/archive", { params: { path: { sessionId } } }),
      ),
    listTurns: (sessionId) =>
      settleList("Turns_list", "TurnSchema", (after) =>
        client.GET("/v1/sessions/{sessionId}/turns", { params: { path: { sessionId }, query: { after } } }),
      ),
    sendTurn: (sessionId, prompt) =>
      settle(
        "Turns_send",
        "TurnSchema",
        client.POST("/v1/sessions/{sessionId}/turns", { params: { path: { sessionId } }, body: { prompt } }),
      ),
    steerTurn: (turnId, prompt) =>
      settle(
        "Turns_steer",
        "SteerSchema",
        client.POST("/v1/turns/{turnId}/steers", { params: { path: { turnId } }, body: { prompt } }),
      ),
    readTranscript: (sessionId, query, signal) =>
      settle(
        "Transcripts_read",
        "TranscriptPageSchema",
        client.GET("/v1/sessions/{sessionId}/transcript", { params: { path: { sessionId }, query }, signal }),
      ),
    listSnapshots: (sessionId) =>
      settleList("Snapshots_list", "SnapshotSchema", (after) =>
        client.GET("/v1/sessions/{sessionId}/snapshots", { params: { path: { sessionId }, query: { after } } }),
      ),
    listCredentialHandovers: (sessionId) =>
      settleList("Sessions_listCredentialHandovers", "CredentialHandoverSchema", (after) =>
        client.GET("/v1/sessions/{sessionId}/credential-handovers", {
          params: { path: { sessionId }, query: { after } },
        }),
      ),
    listStopFailures: (sessionId) =>
      settleList("Sessions_listStopFailures", "StopFailureSchema", (after) =>
        client.GET("/v1/sessions/{sessionId}/stop-failures", { params: { path: { sessionId }, query: { after } } }),
      ),
    listPersonas: () =>
      settleList("Personas_list", "PersonaSchema", (after) =>
        client.GET("/v1/personas", { params: { query: { after } } }),
      ),
    getGitHubConnection: () =>
      settle("GitHubConnections_get", "GitHubConnectionSchema", client.GET("/v1/github-connection")),
    listGitHubInstallations: () =>
      settleList("GitHubConnections_list", "GitHubInstallationSchema", (after) =>
        client.GET("/v1/github-connection/installations", { params: { query: { after } } }),
      ),
    listRepositories: () =>
      settleList("GitHubConnections_listRepositories", "GitHubRepositorySchema", (after) =>
        client.GET("/v1/github-connection/repositories", { params: { query: { after } } }),
      ),
    listIssues: (repository) =>
      settleList("GitHubConnections_listIssues", "GitHubIssueSchema", (after) =>
        client.GET("/v1/github-connection/repositories/{owner}/{name}/issues", {
          params: { path: repository, query: { after } },
        }),
      ),
    listHarnessCatalog: () =>
      settleList("HarnessCatalog_list", "HarnessCatalogEntrySchema", (after) =>
        client.GET("/v1/harnesses", { params: { query: { after } } }),
      ),
    listHarnessPins: () =>
      settleList("HarnessCatalog_listPins", "EffectiveHarnessVersionSchema", (after) =>
        client.GET("/v1/harnesses/pins", { params: { query: { after } } }),
      ),
    pinHarness: (pin) =>
      settle("HarnessCatalog_pin", "HarnessPinSchema", client.PUT("/v1/harnesses/pins", { body: pin })),
    unpinHarness: (harness) =>
      settleEmpty(
        "HarnessCatalog_unpin",
        client.DELETE("/v1/harnesses/pins/{harness}", { params: { path: { harness } } }),
      ),
    currentRelease: () => settle("Releases_current", "ReleaseManifestSchema", client.GET("/v1/releases/current")),
    getPersona: (personaId) =>
      settle(
        "Personas_get",
        "PersonaSchema",
        client.GET("/v1/personas/{personaId}", { params: { path: { personaId } } }),
      ),
    createPersona: (persona) =>
      settle("Personas_create", "PersonaSchema", client.POST("/v1/personas", { body: persona })),
    updatePersona: (personaId, persona) =>
      settle(
        "Personas_update",
        "PersonaSchema",
        client.PUT("/v1/personas/{personaId}", { params: { path: { personaId } }, body: persona }),
      ),
    deletePersona: (personaId) =>
      settleEmpty("Personas_delete", client.DELETE("/v1/personas/{personaId}", { params: { path: { personaId } } })),
    uploadPersonaFile: (digest, sizeBytes) =>
      settle(
        "Personas_uploadFile",
        "PersonaFileUploadSchema",
        client.POST("/v1/personas/file-uploads", { body: { digest, sizeBytes } }),
      ),
    getPersonaFile: getBytes,
    putPersonaFile: putBytes,
    listCrews: () =>
      settleList("Crews_list", "CrewSchema", (after) => client.GET("/v1/crews", { params: { query: { after } } })),
    getCrew: (crewId) =>
      settle("Crews_get", "CrewSchema", client.GET("/v1/crews/{crewId}", { params: { path: { crewId } } })),
    createCrew: (crew) => settle("Crews_create", "CrewSchema", client.POST("/v1/crews", { body: crew })),
    updateCrew: (crewId, crew) =>
      settle(
        "Crews_update",
        "CrewSchema",
        client.PUT("/v1/crews/{crewId}", { params: { path: { crewId } }, body: crew }),
      ),
    deleteCrew: (crewId) =>
      settleEmpty("Crews_delete", client.DELETE("/v1/crews/{crewId}", { params: { path: { crewId } } })),
    listArbiters: () =>
      settleList("Arbiters_list", "ArbiterSchema", (after) =>
        client.GET("/v1/arbiters", { params: { query: { after } } }),
      ),
    getArbiter: (arbiterId) =>
      settle(
        "Arbiters_get",
        "ArbiterSchema",
        client.GET("/v1/arbiters/{arbiterId}", { params: { path: { arbiterId } } }),
      ),
    createArbiter: (arbiter) =>
      settle("Arbiters_create", "ArbiterSchema", client.POST("/v1/arbiters", { body: arbiter })),
    updateArbiter: (arbiterId, arbiter) =>
      settle(
        "Arbiters_update",
        "ArbiterSchema",
        client.PUT("/v1/arbiters/{arbiterId}", { params: { path: { arbiterId } }, body: arbiter }),
      ),
    deleteArbiter: (arbiterId) =>
      settleEmpty("Arbiters_delete", client.DELETE("/v1/arbiters/{arbiterId}", { params: { path: { arbiterId } } })),
    listSecretSets: () =>
      settlePages(
        "SecretSets_list",
        "SecretSetSchema",
        (data) => decodeV84("SecretSetPageSchema", data),
        (after) => client.GET("/v1/secret-sets", { params: { query: { after } } }),
      ),
    getSecretSet: (secretSetId) =>
      settle(
        "SecretSets_get",
        "SecretSetSchema",
        client.GET("/v1/secret-sets/{secretSetId}", { params: { path: { secretSetId } } }),
      ),
    createSecretSet: (secretSet) =>
      settle("SecretSets_create", "SecretSetSchema", client.POST("/v1/secret-sets", { body: secretSet })),
    updateSecretSet: (secretSetId, secretSet) =>
      settle(
        "SecretSets_update",
        "SecretSetSchema",
        client.PUT("/v1/secret-sets/{secretSetId}", { params: { path: { secretSetId } }, body: secretSet }),
      ),
    deleteSecretSet: (secretSetId) =>
      settleEmpty(
        "SecretSets_delete",
        client.DELETE("/v1/secret-sets/{secretSetId}", { params: { path: { secretSetId } } }),
      ),
    startGitHubConnection: (returnUrl, gitHubAccountId) =>
      settle(
        "GitHubConnections_start",
        "GitHubInstallStartSchema",
        client.POST("/v1/github-connection/start", {
          params: {
            query: {
              ...(returnUrl === null ? {} : { returnUrl }),
              ...(gitHubAccountId === null ? {} : { gitHubAccountId }),
            },
          },
        }),
      ),
    listConnections: () =>
      settleList("Connections_list", "ConnectionSummarySchema", (after) =>
        client.GET("/v1/connections", { params: { query: { after } } }),
      ),
    deleteGitHubConnection: (installationId) =>
      settleEmpty(
        "GitHubConnections_delete",
        client.DELETE("/v1/github-connection/installations/{installationId}", { params: { path: { installationId } } }),
      ),
    listPrebuilds: (repository) =>
      settlePages(
        "Prebuilds_list",
        "PrebuildSchema",
        (data) => decodeV84("PrebuildPageSchema", data),
        (after) => client.GET("/v1/prebuilds", { params: { query: { repository, after } } }),
      ),
    listLatestPrebuilds: (state) =>
      settlePages(
        "Prebuilds_listLatest",
        "PrebuildSchema",
        (data) => decodeV84("PrebuildPageSchema", data),
        (after) => client.GET("/v1/prebuilds/latest", { params: { query: { state, after } } }),
      ),
    startPrebuild: (body) => settle("Prebuilds_start", "PrebuildSchema", client.POST("/v1/prebuilds", { body })),
    getPrebuildFailure: (prebuildId) =>
      settle(
        "Prebuilds_getFailure",
        "PrebuildFailureSchema",
        client.GET("/v1/prebuilds/{prebuildId}/failure", { params: { path: { prebuildId } } }),
      ),
    previewPrebuild: (body) =>
      settle("Prebuilds_preview", "PrebuildPreviewSchema", client.POST("/v1/prebuilds/preview", { body })),
    listPrebuildTemplates: () =>
      settleList("PrebuildTemplates_list", "PrebuildTemplateSchema", (after) =>
        client.GET("/v1/prebuild-templates", { params: { query: { after } } }),
      ),
    getPrebuildTemplate: (prebuildTemplateId, prebuildTemplateVersion) =>
      settle(
        "PrebuildTemplates_get",
        "PrebuildTemplateVersionSchema",
        client.GET("/v1/prebuild-templates/{prebuildTemplateId}/versions/{prebuildTemplateVersion}", {
          params: { path: { prebuildTemplateId, prebuildTemplateVersion } },
        }),
      ),
    openTemplatePullRequest: (body) =>
      settle(
        "PrebuildTemplates_openPullRequest",
        "PrebuildTemplatePullRequestSchema",
        client.POST("/v1/prebuild-templates/pull-request", { body }),
      ),
    getTemplatePullRequest: (repository) =>
      settle(
        "PrebuildTemplates_getPullRequest",
        "PrebuildTemplatePullRequestSchema",
        client.GET("/v1/prebuild-templates/pull-request", { params: { query: { repository } } }),
      ),
    listTenants: () =>
      settleList("Identity_listTenants", "MembershipSchema", (after) =>
        client.GET("/v1/whoami/tenants", { params: { query: { after } } }),
      ),
    listDevices: () =>
      settleList("Devices_list", "DeviceSchema", (after) =>
        client.GET("/v1/devices", { params: { query: { after } } }),
      ),
    revokeDevice: (deviceId) =>
      settleEmpty("Devices_revoke", client.DELETE("/v1/devices/{deviceId}", { params: { path: { deviceId } } })),
    listMembers: () =>
      settleList("Members_list", "PrincipalSchema", (after) =>
        client.GET("/v1/members", { params: { query: { after } } }),
      ),
    removeMember: (principalId) =>
      settleEmpty("Members_remove", client.DELETE("/v1/members/{principalId}", { params: { path: { principalId } } })),
    listInvitations: () =>
      settleList("Invitations_list", "InvitationSchema", (after) =>
        client.GET("/v1/invitations", { params: { query: { after } } }),
      ),
    createInvitation: (body) =>
      settle("Invitations_create", "InvitationCreatedSchema", client.POST("/v1/invitations", { body })),
    revokeInvitation: (invitationId) =>
      settleEmpty(
        "Invitations_revoke",
        client.DELETE("/v1/invitations/{invitationId}", { params: { path: { invitationId } } }),
      ),
    listOAuthGrants: () =>
      settleList("OAuthGrants_list", "OAuthGrantSchema", (after) =>
        client.GET("/v1/oauth-grants", { params: { query: { after } } }),
      ),
    planTenantConfig: (body) =>
      settle("TenantConfigs_plan", "ConfigPlanSchema", client.POST("/v1/tenant-config/plan", { body })),
    applyTenantConfig: (body) =>
      settle("TenantConfigs_apply", "ConfigPlanSchema", client.POST("/v1/tenant-config/apply", { body })),
    startClaudeSetup: (secretSetId, harness) =>
      settle(
        "ClaudeSetups_start",
        "ClaudeSetupSchema",
        client.POST("/v1/claude-setups", { body: { secretSetId, harness } }),
      ),
    listClaudeSetups: (secretSetId) =>
      settleList("ClaudeSetups_list", "ClaudeSetupSchema", (after) =>
        client.GET("/v1/claude-setups", { params: { query: { secretSetId, after } } }),
      ),
    getClaudeSetup: (claudeSetupId) =>
      settle(
        "ClaudeSetups_get",
        "ClaudeSetupSchema",
        client.GET("/v1/claude-setups/{claudeSetupId}", { params: { path: { claudeSetupId } } }),
      ),
    submitClaudeSetupCode: (claudeSetupId, code) =>
      settle(
        "ClaudeSetups_submitCode",
        "ClaudeSetupSchema",
        client.POST("/v1/claude-setups/{claudeSetupId}/code", { params: { path: { claudeSetupId } }, body: { code } }),
      ),
    authorizeOpenRouter: (body) =>
      settle(
        "OpenRouterConnections_authorize",
        "OpenRouterAuthorizationSchema",
        client.POST("/v1/openrouter-connection/authorize", { body }),
      ),
    getOpenRouterAuthorization: (openRouterAuthorizationId) =>
      settle(
        "OpenRouterConnections_getAuthorization",
        "OpenRouterAuthorizationSchema",
        client.GET("/v1/openrouter-connection/authorizations/{openRouterAuthorizationId}", {
          params: { path: { openRouterAuthorizationId } },
        }),
      ),
    signInToMistral: (body) =>
      settle(
        "MistralConnections_signIn",
        "MistralSignInSchema",
        client.POST("/v1/mistral-connection/sign-in", { body, fetch: limitedFetch(MISTRAL_SIGN_IN_LIMIT_MS) }),
        undefined,
        MISTRAL_SIGN_IN_LIMIT_MS,
      ),
    getMistralSignIn: (mistralSignInId) =>
      settle(
        "MistralConnections_getSignIn",
        "MistralSignInSchema",
        client.GET("/v1/mistral-connection/sign-ins/{mistralSignInId}", {
          params: { path: { mistralSignInId } },
          fetch: limitedFetch(MISTRAL_SIGN_IN_LIMIT_MS),
        }),
        undefined,
        MISTRAL_SIGN_IN_LIMIT_MS,
      ),
    metricCatalog: (window) =>
      settle("Metrics_catalog", "MetricCatalogSchema", client.GET("/v1/metrics", { params: { query: window } })),
    queryMetric: (metric, query) =>
      settle(
        "Metrics_query",
        "MetricSeriesSetSchema",
        client.GET("/v1/metrics/{metric}/series", { params: { path: { metric }, query } }),
      ),
    metricTurns: (metric, query) =>
      settle(
        "Metrics_turns",
        "MetricTurnPageSchema",
        client.GET("/v1/metrics/{metric}/turns", { params: { path: { metric }, query } }),
      ),
    getPushKey: () => settle("PushKeys_get", "PushKeySchema", client.GET("/v1/push-key")),
    listPushSubscriptions: () =>
      settleList("PushSubscriptions_list", "PushSubscriptionSchema", (after) =>
        client.GET("/v1/push-subscriptions", { params: { query: { after } } }),
      ),
    createPushSubscription: (body) =>
      settle("PushSubscriptions_create", "PushSubscriptionSchema", client.POST("/v1/push-subscriptions", { body })),
    deletePushSubscription: (pushSubscriptionId) =>
      settleEmpty(
        "PushSubscriptions_delete",
        client.DELETE("/v1/push-subscriptions/{pushSubscriptionId}", { params: { path: { pushSubscriptionId } } }),
      ),
    listConnectors: () =>
      settleList("Connectors_list", "ConnectorSchema", (after) =>
        client.GET("/v1/connectors", { params: { query: { after } } }),
      ),
    createConnector: (auth, body) =>
      auth === "Static"
        ? settle("StaticConnectors_create", "ConnectorSchema", client.POST("/v1/static-connectors", { body }))
        : settle("OAuthConnectors_create", "ConnectorSchema", client.POST("/v1/oauth-connectors", { body })),
    updateConnector: ({ connectorId, updatedAt }, body) =>
      settle(
        "Connectors_update",
        "ConnectorSchema",
        client.PUT("/v1/connectors/{connectorId}", { params: { path: { connectorId }, query: { updatedAt } }, body }),
      ),
    deleteConnector: ({ connectorId, updatedAt }) =>
      settleEmpty(
        "Connectors_delete",
        client.DELETE("/v1/connectors/{connectorId}", { params: { path: { connectorId }, query: { updatedAt } } }),
      ),
    setConnectorToken: ({ connectorId, updatedAt }, value) =>
      settle(
        "StaticConnectors_setToken",
        "ConnectorSchema",
        client.PUT("/v1/static-connectors/{connectorId}/token", {
          params: { path: { connectorId }, query: { updatedAt } },
          body: { value },
        }),
      ),
    clearConnectorCredential: ({ connectorId, updatedAt }) =>
      settle(
        "Connectors_clearCredential",
        "ConnectorSchema",
        client.DELETE("/v1/connectors/{connectorId}/credential", {
          params: { path: { connectorId }, query: { updatedAt } },
        }),
      ),
    authorizeConnector: ({ connectorId, updatedAt }) =>
      settle(
        "OAuthConnectors_authorize",
        "ConnectorAuthorizationSchema",
        client.POST("/v1/oauth-connectors/{connectorId}/authorize", {
          params: { path: { connectorId }, query: { updatedAt } },
        }),
      ),
    listEvents: (query) =>
      settle("Events_list", "EventPageSchema", client.GET("/v1/events", { params: { query } }), "EventProblemSchema"),
    followEvents: (listener) => followEvents(apiOrigin, tenantId, accessToken, notify, listener),
    listTriggers: () =>
      settleList("Triggers_list", "TriggerSchema", (after) =>
        client.GET("/v1/triggers", { params: { query: { after } } }),
      ),
    getTrigger: (triggerId) =>
      settle(
        "Triggers_get",
        "TriggerSchema",
        client.GET("/v1/triggers/{triggerId}", { params: { path: { triggerId } } }),
      ),
    createTrigger: (body) => settle("Triggers_create", "TriggerSchema", client.POST("/v1/triggers", { body })),
    updateTrigger: (triggerId, body) =>
      settle(
        "Triggers_update",
        "TriggerSchema",
        client.PATCH("/v1/triggers/{triggerId}", { params: { path: { triggerId } }, body }),
      ),
    deleteTrigger: (triggerId) =>
      settleEmpty("Triggers_delete", client.DELETE("/v1/triggers/{triggerId}", { params: { path: { triggerId } } })),
    pauseTrigger: (triggerId) =>
      settle(
        "Triggers_pause",
        "TriggerSchema",
        client.POST("/v1/triggers/{triggerId}/pause", { params: { path: { triggerId } } }),
      ),
    resumeTrigger: (triggerId) =>
      settle(
        "Triggers_resume",
        "TriggerSchema",
        client.POST("/v1/triggers/{triggerId}/resume", { params: { path: { triggerId } } }),
      ),
    testTrigger: (body) =>
      settle("Triggers_test", "TriggerTestResultSchema", client.POST("/v1/triggers/test", { body })),
  };
};
