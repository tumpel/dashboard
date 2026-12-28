import type { paths } from "@tumpel/openapi/paths";
import { decode } from "@tumpel/schemas";
import { decode as decodeV81 } from "@tumpel/v81-schemas";
import createClient from "openapi-fetch";
import type { ZodError } from "zod";
import type { TokenLookup } from "../auth/oauth";
import { answerWithin, REQUEST_LIMIT_MS } from "./answer-within.ts";
import { followEvents } from "./event-tab.ts";
import {
  ApiFailure,
  type BulkSessionEditOutcome,
  type Decoded,
  type DecodeKey,
  type ListPage,
  type PersonaFileUpload,
  type PersonaSummary,
  SESSION_PAGE_SIZE,
  type TumpelApi,
} from "./port.ts";

type Sent = { data?: unknown; error?: unknown; response: Response };
type DecodeResult<T> = { success: true; data: T; unrecognised: unknown[] } | { success: false; error: ZodError };

const MISTRAL_SIGN_IN_LIMIT_MS = 45_000;
const BULK_EDIT_LIMIT_MS = 45_000;
const FILE_LIMIT_MS = 300_000;

const limitedFetch =
  (limitMs: number) =>
  (request: Request): Promise<Response> =>
    answerWithin(limitMs, (signal) => fetch(request, { signal: AbortSignal.any([request.signal, signal]) }));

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

const PAGE_ITEM_LIMIT = 100;
const BULK_EDIT_SESSION_LIMIT = 50;
type OlderPersona = Extract<ReturnType<typeof decodeV81<"PersonaSchema">>, { success: true }>["data"];

const chunksOf = <T>(rows: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const rowsOf = (data: unknown): unknown[] => (isRecord(data) && Array.isArray(data.items) ? data.items : []);

const lacks =
  (key: string) =>
  (row: unknown): boolean =>
    isRecord(row) && !(key in row);

const olderPersonaSummary = ({ files, ...persona }: OlderPersona): PersonaSummary => ({
  ...persona,
  files: files.flatMap((file) =>
    file.source === "Unrecognised"
      ? []
      : [
          {
            source: file.source,
            path: file.path,
            mediaType: null,
            digest: file.digest,
            sizeBytes: file.sizeBytes,
            createdAt: file.createdAt,
            updatedAt: file.updatedAt,
          },
        ],
  ),
});

const decodePersonaPage = (data: unknown): DecodeResult<ListPage<PersonaSummary>> => {
  const older = rowsOf(data).some(
    (row) => isRecord(row) && Array.isArray(row.files) && row.files.some(lacks("mediaType")),
  );
  if (!older) return decode("PersonaPageSchema", data);
  const items: PersonaSummary[] = [];
  const unrecognised: unknown[] = [];
  for (const row of rowsOf(data)) {
    const persona = decodeV81("PersonaSchema", row);
    if (!persona.success) return persona;
    unrecognised.push(...persona.unrecognised);
    items.push(olderPersonaSummary(persona.data));
  }
  return { success: true, data: { items, nextCursor: null }, unrecognised };
};

const everyPage = async <T>(read: (after?: string) => Promise<ListPage<T>>): Promise<T[]> => {
  const items: T[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await read(after);
    items.push(...page.items);
    if (page.nextCursor === null) return items;
    after = page.nextCursor;
  }
};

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
  const settlePage = async <T>(
    operation: string,
    decodePage: (data: unknown) => DecodeResult<ListPage<T>>,
    sent: Promise<Sent>,
  ): Promise<ListPage<T>> => {
    const data = await answered(operation, sent, notify);
    if (!Array.isArray(data)) return decoded(operation, decodePage(data));
    const items = chunksOf(data, PAGE_ITEM_LIMIT).flatMap(
      (rows) => decoded(operation, decodePage({ items: rows, nextCursor: null })).items,
    );
    return { items, nextCursor: null };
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
    settlePage,
    settlePages: <T>(
      operation: string,
      decodePage: (data: unknown) => DecodeResult<ListPage<T>>,
      request: (after?: string) => Promise<Sent>,
    ): Promise<T[]> => everyPage((after) => settlePage(operation, decodePage, request(after))),
    settleEmpty: (operation: string, sent: Promise<Sent>): Promise<void> =>
      answered(operation, sent, notify).then(() => undefined),
  };
};

const putBytes = async (upload: PersonaFileUpload, path: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> => {
  const answer = await answerWithin(FILE_LIMIT_MS, (signal) =>
    fetch(upload.uploadUrl, { method: "PUT", body: bytes, signal }),
  ).catch(() => null);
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
  const answer = await answerWithin(FILE_LIMIT_MS, (signal) => fetch(url, { signal })).catch(() => null);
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
  const { settle, settlePage, settlePages, settleEmpty } = settling(notify);
  const client = createClient<paths>({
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
  const api: TumpelApi = {
    whoami: () => settle("Identity_whoami", "WhoamiWithEndpointSchema", client.GET("/v1/whoami")),
    listHosts: () => everyPage((after) => api.listHostPage({ after })),
    listHostPage: (query) =>
      settlePage(
        "Hosts_list",
        (data) => decode("HostPageSchema", data),
        client.GET("/v1/hosts", { params: { query } }),
      ),
    listHostUsage: () =>
      settlePages(
        "Hosts_listUsage",
        (data) => decode("HostUsagePageSchema", data),
        (after) => client.GET("/v1/hosts/usage", { params: { query: { after } } }),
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
      settle(
        "Sessions_list",
        "SessionPageSchema",
        client.GET("/v1/sessions", {
          params: {
            query: { ...query, order: "UpdatedDescending", limit: SESSION_PAGE_SIZE, withTotal: false, after },
          },
        }),
      ),
    listSessionStatuses: () =>
      settlePages(
        "SessionStatuses_list",
        (data) => decode("SessionStatusPageSchema", data),
        (after) => client.GET("/v1/session-statuses", { params: { query: { limit: SESSION_PAGE_SIZE, after } } }),
      ),
    getSession: (sessionId) =>
      settle(
        "Sessions_get",
        "SessionSchema",
        client.GET("/v1/sessions/{sessionId}", { params: { path: { sessionId } } }),
      ),
    getSessionView: (sessionId) =>
      settle(
        "SessionViews_read",
        "SessionViewSchema",
        client.GET("/v1/sessions/{sessionId}/view", { params: { path: { sessionId } } }),
      ),
    startSession: (body) => settle("Sessions_start", "StartedSessionSchema", client.POST("/v1/sessions", { body })),
    startSessionFromIssue: (body) =>
      settle(
        "Sessions_startFromIssue",
        "StartedSessionFromIssueSchema",
        client.POST("/v1/sessions/from-issue", { body }),
      ),
    patchSession: (sessionId, body) =>
      settle(
        "Sessions_patch",
        "SessionSchema",
        client.PATCH("/v1/sessions/{sessionId}", { params: { path: { sessionId } }, body }),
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
    archiveSessions: async (sessionIds, cancelled) => {
      const outcomes: BulkSessionEditOutcome[] = [];
      for (const batch of chunksOf(sessionIds, BULK_EDIT_SESSION_LIMIT)) {
        if (cancelled.aborted) break;
        const { results } = await settle(
          "Sessions_bulkEdit",
          "BulkSessionEditResultSchema",
          client.POST("/v1/sessions/bulk-edit", {
            body: { sessionIds: batch, edit: { kind: "Archive" } },
            fetch: async (request) =>
              cancelled.aborted ? Response.json({ results: [] }) : limitedFetch(BULK_EDIT_LIMIT_MS)(request),
          }),
          undefined,
          BULK_EDIT_LIMIT_MS,
        );
        outcomes.push(...results);
      }
      return outcomes;
    },
    listTurns: (sessionId, from) =>
      settlePages(
        "Turns_list",
        (data) => decode("TurnPageSchema", data),
        (after = from) =>
          client.GET("/v1/sessions/{sessionId}/turns", {
            params: { path: { sessionId }, query: { order: "CreatedDescending", after } },
          }),
      ),
    listOlderTurns: (sessionId, after) =>
      settle(
        "Turns_list",
        "TurnPageSchema",
        client.GET("/v1/sessions/{sessionId}/turns", {
          params: { path: { sessionId }, query: { order: "CreatedDescending", after } },
        }),
      ),
    getTurn: (turnId) =>
      settle("Turns_get", "TurnSchema", client.GET("/v1/turns/{turnId}", { params: { path: { turnId } } })),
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
    cancelTurn: (turnId) =>
      settle("Turns_cancel", "TurnSchema", client.POST("/v1/turns/{turnId}/cancel", { params: { path: { turnId } } })),
    listSteers: (turnId) =>
      settlePages(
        "Turns_listSteers",
        (data) => decode("SteerPageSchema", data),
        (after) =>
          client.GET("/v1/turns/{turnId}/steers", {
            params: { path: { turnId }, query: { order: "CreatedAscending", after } },
          }),
      ),
    readTranscript: (sessionId, query, signal) =>
      settle(
        "Transcripts_read",
        "TranscriptPageSchema",
        client.GET("/v1/sessions/{sessionId}/transcript", { params: { path: { sessionId }, query }, signal }),
      ),
    listSnapshots: (sessionId, from) =>
      settlePages(
        "Snapshots_list",
        (data) => decode("SnapshotPageSchema", data),
        (after = from) =>
          client.GET("/v1/sessions/{sessionId}/snapshots", { params: { path: { sessionId }, query: { after } } }),
      ),
    listCredentialHandovers: (sessionId, from) =>
      settlePages(
        "Sessions_listCredentialHandovers",
        (data) => decode("CredentialHandoverPageSchema", data),
        (after = from) =>
          client.GET("/v1/sessions/{sessionId}/credential-handovers", {
            params: { path: { sessionId }, query: { after } },
          }),
      ),
    listStopFailures: (sessionId, from) =>
      settlePages(
        "Sessions_listStopFailures",
        (data) => decode("StopFailurePageSchema", data),
        (after = from) =>
          client.GET("/v1/sessions/{sessionId}/stop-failures", { params: { path: { sessionId }, query: { after } } }),
      ),
    getSessionLifecycle: () =>
      settle("SessionLifecycle_get", "SessionLifecycleReadSchema", client.GET("/v1/session-lifecycle")),
    setSessionLifecycle: (timeouts) =>
      settle(
        "SessionLifecycle_set",
        "SessionLifecycleReadSchema",
        client.PUT("/v1/session-lifecycle", { body: timeouts }),
      ),
    getSubscriptionSettings: () =>
      settle("SubscriptionSettings_get", "SubscriptionSettingsSchema", client.GET("/v1/subscription-settings")),
    setSubscriptionSettings: (settings) =>
      settle(
        "SubscriptionSettings_set",
        "SubscriptionSettingsSchema",
        client.PUT("/v1/subscription-settings", { body: settings }),
      ),
    getLimits: () => settle("Limits_get", "TenantLimitsSchema", client.GET("/v1/limits")),
    setLimits: (body) => settle("Limits_set", "TenantLimitsSchema", client.PUT("/v1/limits", { body })),
    getDeploymentLimits: () =>
      settle("DeploymentLimitsOperations_get", "DeploymentLimitsSchema", client.GET("/v1/deployment-limits")),
    patchDeploymentLimits: (body) =>
      settle(
        "DeploymentLimitsOperations_update",
        "DeploymentLimitsSchema",
        client.PATCH("/v1/deployment-limits", { body }),
      ),
    listPrebuildConfigurations: (repository) =>
      everyPage((after) => api.listPrebuildConfigurationPage({ repository, after })),
    listPrebuildConfigurationPage: (query) =>
      settlePage(
        "PrebuildConfigurations_list",
        (data) => decode("PrebuildConfigurationPageSchema", data),
        client.GET("/v1/prebuild-configurations", { params: { query } }),
      ),
    getPrebuildConfiguration: (prebuildConfigurationId) =>
      settle(
        "PrebuildConfigurations_get",
        "PrebuildConfigurationSchema",
        client.GET("/v1/prebuild-configurations/{prebuildConfigurationId}", {
          params: { path: { prebuildConfigurationId } },
        }),
      ),
    createPrebuildConfiguration: (body) =>
      settle(
        "PrebuildConfigurations_create",
        "PrebuildConfigurationSchema",
        client.POST("/v1/prebuild-configurations", { body }),
      ),
    updatePrebuildConfiguration: (prebuildConfigurationId, body) =>
      settle(
        "PrebuildConfigurations_update",
        "PrebuildConfigurationSchema",
        client.PATCH("/v1/prebuild-configurations/{prebuildConfigurationId}", {
          params: { path: { prebuildConfigurationId } },
          body,
        }),
      ),
    attachPrebuildSecretSet: (prebuildConfigurationId, secretSetId) =>
      settle(
        "PrebuildConfigurationSecretSets_attach",
        "PrebuildConfigurationSchema",
        client.PUT("/v1/prebuild-configurations/{prebuildConfigurationId}/secret-sets/{secretSetId}", {
          params: { path: { prebuildConfigurationId, secretSetId } },
        }),
      ),
    detachPrebuildSecretSet: (prebuildConfigurationId, secretSetId) =>
      settle(
        "PrebuildConfigurationSecretSets_detach",
        "PrebuildConfigurationSchema",
        client.DELETE("/v1/prebuild-configurations/{prebuildConfigurationId}/secret-sets/{secretSetId}", {
          params: { path: { prebuildConfigurationId, secretSetId } },
        }),
      ),
    setPrebuildConfigurationStatus: (prebuildConfigurationId, status) =>
      settle(
        "PrebuildConfigurations_setStatus",
        "PrebuildConfigurationSchema",
        client.PUT("/v1/prebuild-configurations/{prebuildConfigurationId}/status", {
          params: { path: { prebuildConfigurationId } },
          body: { status },
        }),
      ),
    deletePrebuildConfiguration: (prebuildConfigurationId) =>
      settleEmpty(
        "PrebuildConfigurations_delete",
        client.DELETE("/v1/prebuild-configurations/{prebuildConfigurationId}", {
          params: { path: { prebuildConfigurationId } },
        }),
      ),
    getPrebuildSettings: () =>
      settle("PrebuildSettingsOperations_get", "PrebuildSettingsSchema", client.GET("/v1/prebuild-settings")),
    updatePrebuildSettings: (body) =>
      settle(
        "PrebuildSettingsOperations_update",
        "PrebuildSettingsSchema",
        client.PATCH("/v1/prebuild-settings", { body }),
      ),
    newestPrebuild: (repository) =>
      settle(
        "Prebuilds_list",
        "PrebuildPageSchema",
        client.GET("/v1/prebuilds", { params: { query: { repository, order: "CreatedDescending", limit: 1 } } }),
      ).then((page) => page.items[0] ?? null),
    getPrebuildFailure: (prebuildId) =>
      settle(
        "Prebuilds_getFailure",
        "PrebuildFailureSchema",
        client.GET("/v1/prebuilds/{prebuildId}/failure", { params: { path: { prebuildId } } }),
      ),
    previewPrebuild: (repository, branch) =>
      settle(
        "Prebuilds_preview",
        "PrebuildPreviewSchema",
        client.POST("/v1/prebuilds/preview", {
          body: { source: "RepositoryFile", repository, branch: branch === "" ? undefined : branch },
        }),
      ),
    listPrebuildTemplates: () =>
      settlePages(
        "PrebuildTemplates_list",
        (data) => decode("PrebuildTemplatePageSchema", data),
        (after) => client.GET("/v1/prebuild-templates", { params: { query: { after } } }),
      ),
    openPrebuildTemplatePullRequest: (body) =>
      settle(
        "PrebuildTemplates_openPullRequest",
        "PrebuildTemplatePullRequestSchema",
        client.POST("/v1/prebuild-templates/pull-request", { body }),
      ),
    getPrebuildTemplatePullRequest: (repository, branch) =>
      settle(
        "PrebuildTemplates_getPullRequest",
        "PrebuildTemplatePullRequestSchema",
        client.GET("/v1/prebuild-templates/pull-request", {
          params: { query: { repository, branch: branch === "" ? undefined : branch } },
        }),
      ).catch((error: unknown) => {
        if (
          error instanceof ApiFailure &&
          error.failure.kind === "Problem" &&
          error.failure.status === 404 &&
          error.failure.problem.code === "NotFound"
        )
          return null;
        throw error;
      }),
    listPersonas: () => everyPage((after) => api.listPersonaPage({ after })),
    listPersonaPage: (query) =>
      settlePage("Personas_list", decodePersonaPage, client.GET("/v1/personas", { params: { query } })),
    getGitHubConnection: () =>
      settle("GitHubConnections_get", "GitHubConnectionSchema", client.GET("/v1/github-connection")),
    listGitHubInstallations: () =>
      settlePages(
        "GitHubConnections_list",
        (data) => decode("GitHubInstallationPageSchema", data),
        (after) => client.GET("/v1/github-connection/installations", { params: { query: { after } } }),
      ),
    listRepositories: () =>
      settlePages(
        "GitHubConnections_listRepositories",
        (data) => decode("GitHubRepositoryPageSchema", data),
        (after) => client.GET("/v1/github-connection/repositories", { params: { query: { after } } }),
      ),
    listIssues: (repository) =>
      settlePages(
        "GitHubConnections_listIssues",
        (data) => decode("GitHubIssuePageSchema", data),
        (after) =>
          client.GET("/v1/github-connection/repositories/{owner}/{name}/issues", {
            params: { path: repository, query: { after } },
          }),
      ),
    listHarnessCatalog: () => everyPage((after) => api.listHarnessPage({ after })),
    listHarnessPage: (query) =>
      settlePage(
        "HarnessCatalog_list",
        (data) => decode("HarnessCatalogPageSchema", data),
        client.GET("/v1/harnesses", { params: { query } }),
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
    patchPersona: (personaId, patch) =>
      settle(
        "Personas_patch",
        "PersonaSchema",
        client.PATCH("/v1/personas/{personaId}", { params: { path: { personaId } }, body: patch }),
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
    listCrews: (query) => settle("Crews_list", "CrewPageSchema", client.GET("/v1/crews", { params: { query } })),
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
    listSubscriptions: (query) =>
      settle("Subscriptions_list", "SubscriptionPageSchema", client.GET("/v1/subscriptions", { params: { query } })),
    getSubscription: (subscriptionId) =>
      settle(
        "Subscriptions_get",
        "SubscriptionSchema",
        client.GET("/v1/subscriptions/{subscriptionId}", { params: { path: { subscriptionId } } }),
      ),
    pauseSubscription: (subscriptionId, message) =>
      settle(
        "Subscriptions_pause",
        "SubscriptionSchema",
        client.POST("/v1/subscriptions/{subscriptionId}/pause", {
          params: { path: { subscriptionId } },
          body: { message },
        }),
      ),
    resumeSubscription: (subscriptionId) =>
      settle(
        "Subscriptions_resume",
        "SubscriptionSchema",
        client.POST("/v1/subscriptions/{subscriptionId}/resume", { params: { path: { subscriptionId } } }),
      ),
    listArbiters: () => everyPage((after) => api.listArbiterPage({ after })),
    listArbiterPage: (query) =>
      settlePage(
        "Arbiters_list",
        (data) => decode("ArbiterPageSchema", data),
        client.GET("/v1/arbiters", { params: { query } }),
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
    listSecretSets: () => everyPage((after) => api.listSecretSetPage({ after })),
    listSecretSetPage: (query) =>
      settlePage(
        "SecretSets_list",
        (data) => decode("SecretSetPageSchema", data),
        client.GET("/v1/secret-sets", { params: { query } }),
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
      settlePages(
        "Connections_list",
        (data) => decode("ConnectionPageSchema", data),
        (after) => client.GET("/v1/connections", { params: { query: { after } } }),
      ),
    deleteGitHubConnection: (installationId) =>
      settleEmpty(
        "GitHubConnections_delete",
        client.DELETE("/v1/github-connection/installations/{installationId}", { params: { path: { installationId } } }),
      ),
    listTenants: () =>
      settlePages(
        "Identity_listTenants",
        (data) => decode("MembershipPageSchema", data),
        (after) => client.GET("/v1/whoami/tenants", { params: { query: { after } } }),
      ),
    listDevicePage: (query) =>
      settlePage(
        "Devices_list",
        (data) => decode("DevicePageSchema", data),
        client.GET("/v1/devices", { params: { query } }),
      ),
    revokeDevice: (deviceId) =>
      settleEmpty("Devices_revoke", client.DELETE("/v1/devices/{deviceId}", { params: { path: { deviceId } } })),
    listMembers: () => everyPage((after) => api.listMemberPage({ after })),
    listMemberPage: (query) =>
      settlePage(
        "Members_list",
        (data) => decode("PrincipalPageSchema", data),
        client.GET("/v1/members", { params: { query } }),
      ),
    removeMember: (principalId) =>
      settleEmpty("Members_remove", client.DELETE("/v1/members/{principalId}", { params: { path: { principalId } } })),
    listInvitationPage: (query) =>
      settlePage(
        "Invitations_list",
        (data) => decode("InvitationPageSchema", data),
        client.GET("/v1/invitations", { params: { query } }),
      ),
    createInvitation: (body) =>
      settle("Invitations_create", "InvitationCreatedSchema", client.POST("/v1/invitations", { body })),
    revokeInvitation: (invitationId) =>
      settleEmpty(
        "Invitations_revoke",
        client.DELETE("/v1/invitations/{invitationId}", { params: { path: { invitationId } } }),
      ),
    listOAuthGrants: () =>
      settlePages(
        "OAuthGrants_list",
        (data) => decode("OAuthGrantPageSchema", data),
        (after) => client.GET("/v1/oauth-grants", { params: { query: { after } } }),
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
      settlePages(
        "ClaudeSetups_list",
        (data) => decode("ClaudeSetupPageSchema", data),
        (after) => client.GET("/v1/claude-setups", { params: { query: { secretSetId, after } } }),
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
      settlePages(
        "PushSubscriptions_list",
        (data) => decode("PushSubscriptionPageSchema", data),
        (after) => client.GET("/v1/push-subscriptions", { params: { query: { after } } }),
      ),
    createPushSubscription: (body) =>
      settle("PushSubscriptions_create", "PushSubscriptionSchema", client.POST("/v1/push-subscriptions", { body })),
    deletePushSubscription: (pushSubscriptionId) =>
      settleEmpty(
        "PushSubscriptions_delete",
        client.DELETE("/v1/push-subscriptions/{pushSubscriptionId}", { params: { path: { pushSubscriptionId } } }),
      ),
    listConnectors: () => everyPage((after) => api.listConnectorPage({ after })),
    listConnectorPage: (query) =>
      settlePage(
        "Connectors_list",
        (data) => decode("ConnectorPageSchema", data),
        client.GET("/v1/connectors", { params: { query } }),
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
    listTriggers: () => everyPage((after) => api.listTriggerPage({ after })),
    listTriggerPage: (query) =>
      settlePage(
        "Triggers_list",
        (data) => decode("TriggerPageSchema", data),
        client.GET("/v1/triggers", { params: { query } }),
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
  return api;
};
