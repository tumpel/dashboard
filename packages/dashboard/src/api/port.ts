import type {
  ArbiterCreateSchema,
  ArbiterListQuerySchema,
  ArbiterUpdateSchema,
  ClaudeSetupHarnessSchema,
  ConnectorListQuerySchema,
  ConnectorUpdateSchema,
  CrewCreateSchema,
  CrewListQuerySchema,
  CrewUpdateSchema,
  DeviceListQuerySchema,
  decode,
  EventQuerySchema,
  GitHubRepositoryPathSchema,
  HarnessListQuerySchema,
  HostListQuerySchema,
  HostPatchSchema,
  InvitationCreateSchema,
  InvitationListQuerySchema,
  MetricBucketSchema,
  MetricKindSchema,
  MetricSeriesQuerySchema,
  MetricTurnQuerySchema,
  MetricWindowSchema,
  MistralSignInStartSchema,
  ModelProviderSchema,
  OpenRouterAuthorizationStartSchema,
  PersonaCreateSchema,
  PersonaFileSchema,
  PersonaListQuerySchema,
  PersonaPatchSchema,
  PersonaUpdateSchema,
  PrebuildConfigurationCreateSchema,
  PrebuildConfigurationListQuerySchema,
  PrebuildConfigurationPatchSchema,
  PrebuildConfigurationStatusChoiceSchema,
  PrebuildSettingsPatchSchema,
  PrebuildTemplatePullRequestOpenSchema,
  PrincipalListQuerySchema,
  PushSubscriptionCreateSchema,
  SecretKeySchema,
  SecretSetCreateSchema,
  SecretSetListQuerySchema,
  SecretSetUpdateSchema,
  SessionLifecycleTimeoutsSchema,
  SessionListQuerySchema,
  SessionPatchSchema,
  SessionStartFromIssueSchema,
  SessionStartSchema,
  StaticConnectorCreateSchema,
  SubscriptionListQuerySchema,
  SubscriptionSettingsSchema,
  TenantConfigApplySchema,
  TenantConfigPlanRequestSchema,
  TenantConfigSchema,
  TranscriptFollowPairSchema,
  TranscriptQuerySchema,
  TriggerCreateSchema,
  TriggerListQuerySchema,
  TriggerPatchSchema,
  TriggerTestSchema,
} from "@tumpel/schemas";
import type { z } from "zod";
import type {
  DetailedLine,
  DetailedPage,
  Titled,
  TitledTrigger,
  Worked,
  WorkProgress,
  WorkReport,
} from "./next-contract.ts";

export type { CompactToolOutcome, TurnWork, WorkProgress, WorkReport, WorkTask } from "./next-contract.ts";

export type DecodeKey = Parameters<typeof decode>[0];
export type Decoded<K extends DecodeKey> = Extract<ReturnType<typeof decode<K>>, { success: true }>["data"];

export interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
  total?: number | undefined;
}

export type Host = Decoded<"HostSchema">;
export type HostPatch = z.infer<typeof HostPatchSchema>;
export type TenantEvent = Exclude<Decoded<"TenantEventSchema">, { event: "Unrecognised" }>;
export type EventQuery = z.infer<typeof EventQuerySchema>;
export type EventPage = Decoded<"EventPageSchema">;
export type Trigger = TitledTrigger<Decoded<"TriggerSchema">>;
export type TriggerSummary = Decoded<"TriggerSummarySchema">;
export type TriggerCreate = TitledTrigger<z.infer<typeof TriggerCreateSchema>>;
export type TriggerPatch = TitledTrigger<z.infer<typeof TriggerPatchSchema>>;
export type TriggerSource = Extract<TriggerCreate["source"], { kind: "GitHub" | "Connector" }>;
export type ConnectorTriggerSource = Extract<TriggerSource, { kind: "Connector" }>;
export type TriggerEvent = Extract<TriggerSource, { kind: "GitHub" }>["event"];
export type TriggerCondition = TriggerSource["conditions"][number];
export type TriggerTest = z.infer<typeof TriggerTestSchema>;
export type TriggerTestResult = Decoded<"TriggerTestResultSchema">;
export type ScheduleTriggerSource = Extract<Trigger["source"], { kind: "Schedule" }>;
export type TriggerStartRefused = Decoded<"TriggerStartRefusedEventSchema">;

export type TranscriptFollowPair = z.infer<typeof TranscriptFollowPairSchema>;
export type TranscriptFrame =
  | Decoded<"TranscriptFollowingSchema">
  | Decoded<"TranscriptAppendedSchema">
  | Decoded<"TranscriptStoredSchema">;

export interface LiveStatus {
  state: "Live" | "Reconnecting" | "Stopped";
  reconnect?: () => void;
}
export const LIVE: LiveStatus = { state: "Live" };

export interface EventListener {
  onEvent(event: TenantEvent): void;
  onGap(): void;
  onReady(): void;
  onReset(): void;
  onLost(): void;
  onFailed(reconnect?: () => void): void;
  onTranscript(frame: TranscriptFrame): void;
  onTranscriptReconnect(): void;
}

export interface EventSubscription {
  setTranscriptFollows(sessions: TranscriptFollowPair[]): void;
  stop(): void;
}
export type ReportedHostUsage = Decoded<"ReportedHostUsageSchema">;
export type Session = Titled<Decoded<"SessionSchema">>;
export type BulkSessionEditOutcome = Decoded<"BulkSessionEditResultSchema">["results"][number];
type DecodedSummary = Decoded<"SessionPageSchema">["items"][number];
export type SessionSummary = Titled<DecodedSummary> & { lastTurn: Worked<DecodedSummary["lastTurn"]> };
export type SessionPage = Omit<Decoded<"SessionPageSchema">, "items"> & { items: SessionSummary[] };
export type SessionView = Omit<Decoded<"SessionViewSchema">, "session" | "turns"> & {
  session: SessionSummary;
  turns: TurnPage;
};
export type SessionStatus = Decoded<"SessionStatusPageSchema">["items"][number];
export const SESSION_PAGE_SIZE = 50;

export const PERSONA_FILE_MEDIA_TYPE = "application/octet-stream";
export type SessionListQuery = z.infer<typeof SessionListQuerySchema> & { failed?: boolean };
export type Whoami = Decoded<"WhoamiWithEndpointSchema">;
export type MintedEnrolmentToken = Decoded<"MintedEnrolmentTokenSchema">;
export type Problem = Decoded<"EventProblemSchema">;
export type Persona = Decoded<"PersonaSchema">;
type PersonaFileSummary = Decoded<"PersonaSummarySchema">["files"][number];
export type PersonaSummary = Omit<
  Decoded<"PersonaSummarySchema">,
  "files" | "sessionLifecycle" | "resolvedSessionLifecycle"
> & {
  files: (Omit<PersonaFileSummary, "mediaType"> & { mediaType: string | null })[];
};
export type KnownPersona = Omit<Persona, "files"> & { files: z.infer<typeof PersonaFileSchema>[] };
export type SessionStart = Titled<z.infer<typeof SessionStartSchema>>;
export type SessionPatch = z.infer<typeof SessionPatchSchema>;
export type StartedSession = Decoded<"StartedSessionSchema">;
export type SessionStartFromIssue = z.infer<typeof SessionStartFromIssueSchema>;
export type StartedSessionFromIssue = Decoded<"StartedSessionFromIssueSchema">;
export type GitHubRepository = Decoded<"GitHubRepositorySchema">;
export type GitHubRepositoryPath = z.infer<typeof GitHubRepositoryPathSchema>;
export type GitHubIssue = Decoded<"GitHubIssueSchema">;
export type Turn = Worked<Decoded<"TurnSchema">>;
export type TurnSummary = Worked<Decoded<"TurnSummarySchema">>;
export type TurnPage = Omit<Decoded<"TurnPageSchema">, "items"> & { items: TurnSummary[] };
export const TURN_PAGE_SIZE = 5;
export type Steer = Decoded<"SteerSchema">;
export type Subscription = Decoded<"SubscriptionSchema"> & { report?: WorkReport };
export type SubscriptionSummary = Decoded<"SubscriptionPageSchema">["items"][number] & { progress?: WorkProgress };
export type SubscriptionPage = Omit<Decoded<"SubscriptionPageSchema">, "items"> & { items: SubscriptionSummary[] };
export type SubscriptionState = Decoded<"SubscriptionStateSchema">;
export type SubscriptionPauseReason = Decoded<"SubscriptionPauseReasonSchema">;
export type SubscriptionEndReason = Decoded<"SubscriptionEndReasonSchema">;
export type SubscriptionSettings = Decoded<"SubscriptionSettingsSchema">;
export type SubscriptionSettingsSet = z.infer<typeof SubscriptionSettingsSchema>;
export type SubscriptionListQuery = z.infer<typeof SubscriptionListQuerySchema>;
export type TranscriptQuery = z.infer<typeof TranscriptQuerySchema> & { full?: boolean };
export type TranscriptText = DetailedLine<Decoded<"CompactTranscriptLineSchema">>;
export type TranscriptPage = DetailedPage<Decoded<"TranscriptPageSchema">, TranscriptText>;
export type Snapshot = Decoded<"SnapshotSchema">;
export type CredentialHandover = Decoded<"CredentialHandoverSchema">;
export type StopFailure = Decoded<"StopFailureSchema">;
export type GitHubInstallation = Decoded<"GitHubInstallationSchema">;
export type GitHubConnection = Decoded<"GitHubConnectionSchema">;
export type HarnessCatalogEntry = Decoded<"HarnessCatalogEntrySchema">;
export type Harness = z.infer<typeof PersonaCreateSchema>["harness"];
export type ReleaseManifest = Decoded<"ReleaseManifestSchema">;
export type SessionLifecycleRead = Decoded<"SessionLifecycleReadSchema">;
export type SessionLifecycleTimeouts = z.infer<typeof SessionLifecycleTimeoutsSchema>;
export type PrebuildConfiguration = Decoded<"PrebuildConfigurationSchema">;
export type PrebuildConfigurationCreate = z.infer<typeof PrebuildConfigurationCreateSchema>;
export type PrebuildConfigurationPatch = z.infer<typeof PrebuildConfigurationPatchSchema>;
export type PrebuildStatusChoice = z.infer<typeof PrebuildConfigurationStatusChoiceSchema>;
export type PrebuildSettings = Decoded<"PrebuildSettingsSchema">;
export type PrebuildSettingsPatch = z.infer<typeof PrebuildSettingsPatchSchema>;
export type Prebuild = Decoded<"PrebuildSchema">;
export type PrebuildFailure = Decoded<"PrebuildFailureSchema">;
export type PrebuildPreview = Decoded<"PrebuildPreviewSchema">;
export type PrebuildTemplate = Decoded<"PrebuildTemplateSchema">;
export type PrebuildTemplatePullRequestOpen = z.infer<typeof PrebuildTemplatePullRequestOpenSchema>;
export type PrebuildTemplatePullRequest = Decoded<"PrebuildTemplatePullRequestSchema">;
export type SessionPrebuildLayer = Decoded<"SessionPrebuildLayerSchema">;
export type PersonaCreate = z.infer<typeof PersonaCreateSchema>;
export type PersonaPatch = z.infer<typeof PersonaPatchSchema>;
export type PersonaUpdate = z.infer<typeof PersonaUpdateSchema>;
export type Crew = Decoded<"CrewSchema">;
export type CrewPage = Decoded<"CrewPageSchema">;
export type CrewListQuery = z.infer<typeof CrewListQuerySchema>;
export type CrewMember = Crew["members"][number];
export type CrewPicker = Crew["picker"];
export type CrewCreate = z.infer<typeof CrewCreateSchema>;
export type CrewUpdate = z.infer<typeof CrewUpdateSchema>;
export type Arbiter = Decoded<"ArbiterSchema">;
export type ArbiterProvider = ArbiterCreate["provider"];
export type ArbiterCreate = z.infer<typeof ArbiterCreateSchema>;
export type ArbiterUpdate = z.infer<typeof ArbiterUpdateSchema>;
export type PersonaFileWrite = NonNullable<PersonaCreate["files"]>[number];
export type PersonaFileUpload = Decoded<"PersonaFileUploadSchema">;
export type SecretSet = Decoded<"SecretSetSchema">;
export type SecretKey = SecretSet["keys"][number];
export type KnownSecretKey = z.infer<typeof SecretKeySchema>;
export type KnownSecretSet = Omit<SecretSet, "keys"> & { keys: KnownSecretKey[] };
export type SecretSetCreate = z.infer<typeof SecretSetCreateSchema>;
export type SecretSetUpdate = z.infer<typeof SecretSetUpdateSchema>;
export type SecretValue = SecretSetCreate["secrets"][number];
export type SecretMemberUpdate = SecretSetUpdate["secrets"][number];
export type ModelProvider = z.infer<typeof ModelProviderSchema>;
export type GitHubInstallStart = Decoded<"GitHubInstallStartSchema">;
export type ConnectionSummary = Decoded<"ConnectionSummarySchema">;
export type OAuthGrant = Decoded<"OAuthGrantSchema">;
export type TenantConfig = z.infer<typeof TenantConfigSchema>;
export type TenantConfigPlanRequest = z.infer<typeof TenantConfigPlanRequestSchema>;
export type TenantConfigApply = z.infer<typeof TenantConfigApplySchema>;
export type ConfigPlan = Decoded<"ConfigPlanSchema">;
export type ConfigChange = ConfigPlan["changes"][number];
export type ClaudeSetup = Decoded<"ClaudeSetupSchema">;
export type ClaudeSetupStatus = ClaudeSetup["status"];
export type ClaudeSetupHarness = z.infer<typeof ClaudeSetupHarnessSchema>;
export type ClaudeSetupFailureReason = Extract<ClaudeSetupStatus, { state: "Failed" }>["reason"];
export type OpenRouterAuthorization = Decoded<"OpenRouterAuthorizationSchema">;
export type OpenRouterAuthorizationStart = z.infer<typeof OpenRouterAuthorizationStartSchema>;
export type OpenRouterAuthorizationStatus = OpenRouterAuthorization["status"];
export type OpenRouterAuthorizationFailureReason = Extract<
  OpenRouterAuthorizationStatus,
  { state: "Failed" }
>["reason"];

export type MistralSignIn = Decoded<"MistralSignInSchema">;
export type MistralSignInStart = z.infer<typeof MistralSignInStartSchema>;
export type MistralSignInStatus = MistralSignIn["status"];
export type MistralSignInFailureReason = Extract<MistralSignInStatus, { state: "Failed" }>["reason"];

export type MetricBucket = z.infer<typeof MetricBucketSchema>;
export type MetricKind = z.infer<typeof MetricKindSchema>;
export type MetricWindow = z.infer<typeof MetricWindowSchema>;
export type MetricCatalog = Decoded<"MetricCatalogSchema">;
export type MetricEntry = MetricCatalog["metrics"][number];
export type MetricSeriesQuery = z.infer<typeof MetricSeriesQuerySchema>;
export type MetricSeriesSet = Decoded<"MetricSeriesSetSchema">;
export type MetricSeries = MetricSeriesSet["series"][number];
export type MetricPoint = MetricSeries["points"][number];
export type MetricTurnQuery = z.infer<typeof MetricTurnQuerySchema>;
export type MetricTurnPage = Decoded<"MetricTurnPageSchema">;
export type MetricTurnPoint = MetricTurnPage["points"][number];

export type Device = Decoded<"DeviceSchema">;
export type Membership = Decoded<"MembershipSchema">;
export type Member = Decoded<"PrincipalSchema">;
export type Invitation = Decoded<"InvitationSchema">;
export type InvitationCreate = z.infer<typeof InvitationCreateSchema>;
export type InvitationCreated = Decoded<"InvitationCreatedSchema">;
export type Role = InvitationCreate["role"];
export type Connector = Decoded<"ConnectorSchema">;
export type ConnectorStatus = Connector["status"];
export type ConnectorCreate = z.infer<typeof StaticConnectorCreateSchema>;
export type ConnectorUpdate = z.infer<typeof ConnectorUpdateSchema>;
export type ConnectorAuthorization = Decoded<"ConnectorAuthorizationSchema">;
export type PushKey = Decoded<"PushKeySchema">;
export type PushSubscription = Decoded<"PushSubscriptionSchema">;
export type PushSubscriptionCreate = z.infer<typeof PushSubscriptionCreateSchema>;

export type Failure =
  | { kind: "Problem"; status: number; problem: Problem }
  | { kind: "Unreachable"; detail: string }
  | { kind: "Unexpected"; status: number; detail: string }
  | { kind: "OutOfStep"; operation: string; detail: string };

export class ApiFailure extends Error {
  readonly failure: Failure;

  constructor(failure: Failure) {
    super(failure.kind === "Problem" ? failure.problem.title : failure.detail);
    this.failure = failure;
  }
}

export const failureOf = (error: unknown): Failure =>
  error instanceof ApiFailure
    ? error.failure
    : { kind: "Unexpected", status: 0, detail: error instanceof Error ? error.message : String(error) };

export const problemCode = (error: unknown): Problem["code"] | null =>
  error instanceof ApiFailure && error.failure.kind === "Problem" ? error.failure.problem.code : null;

export const isSignedOut = (error: unknown): boolean =>
  error instanceof ApiFailure && error.failure.kind === "Problem" && error.failure.status === 401;

export interface TumpelApi {
  whoami(): Promise<Whoami>;
  listHosts(): Promise<Host[]>;
  listHostPage(query: z.infer<typeof HostListQuerySchema>): Promise<ListPage<Host>>;
  listHostUsage(): Promise<ReportedHostUsage[]>;
  getHost(hostId: string): Promise<Host>;
  patchHost(hostId: string, patch: HostPatch): Promise<Host>;
  revokeHost(hostId: string): Promise<Host>;
  removeHost(hostId: string): Promise<void>;
  mintEnrolmentToken(expiresInSeconds: number): Promise<MintedEnrolmentToken>;
  listSessions(query: Omit<SessionListQuery, "limit" | "withTotal">): Promise<SessionPage>;
  listSessionStatuses(): Promise<SessionStatus[]>;
  getSession(sessionId: string): Promise<Session>;
  getSessionView(sessionId: string): Promise<SessionView>;
  startSession(body: SessionStart): Promise<StartedSession>;
  startSessionFromIssue(body: SessionStartFromIssue): Promise<StartedSessionFromIssue>;
  setSessionTitle(sessionId: string, title: string): Promise<Session>;
  patchSession(sessionId: string, patch: SessionPatch): Promise<Session>;
  stopSession(sessionId: string, cancelTurn: boolean): Promise<Session>;
  archiveSession(sessionId: string): Promise<Session>;
  archiveSessions(sessionIds: readonly string[], cancelled: AbortSignal): Promise<BulkSessionEditOutcome[]>;
  listTurns(sessionId: string, after?: string): Promise<TurnSummary[]>;
  listOlderTurns(sessionId: string, after: string): Promise<TurnPage>;
  getTurn(turnId: string): Promise<Turn>;
  sendTurn(sessionId: string, prompt: string): Promise<Turn>;
  steerTurn(turnId: string, prompt: string): Promise<Steer>;
  cancelTurn(turnId: string): Promise<Turn>;
  listSteers(turnId: string): Promise<Steer[]>;
  readTranscript(sessionId: string, query: TranscriptQuery, signal: AbortSignal): Promise<TranscriptPage>;
  listSnapshots(sessionId: string, after?: string): Promise<Snapshot[]>;
  listCredentialHandovers(sessionId: string, after?: string): Promise<CredentialHandover[]>;
  listStopFailures(sessionId: string, after?: string): Promise<StopFailure[]>;
  getSessionLifecycle(): Promise<SessionLifecycleRead>;
  setSessionLifecycle(timeouts: SessionLifecycleTimeouts): Promise<SessionLifecycleRead>;
  getSubscriptionSettings(): Promise<SubscriptionSettings>;
  setSubscriptionSettings(settings: SubscriptionSettingsSet): Promise<SubscriptionSettings>;
  listPrebuildConfigurations(repository?: string): Promise<PrebuildConfiguration[]>;
  listPrebuildConfigurationPage(
    query: z.infer<typeof PrebuildConfigurationListQuerySchema>,
  ): Promise<ListPage<PrebuildConfiguration>>;
  getPrebuildConfiguration(prebuildConfigurationId: string): Promise<PrebuildConfiguration>;
  createPrebuildConfiguration(body: PrebuildConfigurationCreate): Promise<PrebuildConfiguration>;
  updatePrebuildConfiguration(
    prebuildConfigurationId: string,
    patch: PrebuildConfigurationPatch,
  ): Promise<PrebuildConfiguration>;
  attachPrebuildSecretSet(prebuildConfigurationId: string, secretSetId: string): Promise<PrebuildConfiguration>;
  detachPrebuildSecretSet(prebuildConfigurationId: string, secretSetId: string): Promise<PrebuildConfiguration>;
  setPrebuildConfigurationStatus(
    prebuildConfigurationId: string,
    status: PrebuildStatusChoice,
  ): Promise<PrebuildConfiguration>;
  deletePrebuildConfiguration(prebuildConfigurationId: string): Promise<void>;
  getPrebuildSettings(): Promise<PrebuildSettings>;
  updatePrebuildSettings(patch: PrebuildSettingsPatch): Promise<PrebuildSettings>;
  newestPrebuild(repository: string): Promise<Prebuild | null>;
  getPrebuildFailure(prebuildId: string): Promise<PrebuildFailure>;
  previewPrebuild(repository: string, branch: string): Promise<PrebuildPreview>;
  listPrebuildTemplates(): Promise<PrebuildTemplate[]>;
  openPrebuildTemplatePullRequest(body: PrebuildTemplatePullRequestOpen): Promise<PrebuildTemplatePullRequest>;
  getPrebuildTemplatePullRequest(repository: string, branch: string): Promise<PrebuildTemplatePullRequest | null>;
  listPersonas(): Promise<PersonaSummary[]>;
  listPersonaPage(query: z.infer<typeof PersonaListQuerySchema>): Promise<ListPage<PersonaSummary>>;
  getGitHubConnection(): Promise<GitHubConnection>;
  listGitHubInstallations(): Promise<GitHubInstallation[]>;
  listRepositories(): Promise<GitHubRepository[]>;
  listIssues(repository: GitHubRepositoryPath): Promise<GitHubIssue[]>;
  listHarnessCatalog(): Promise<HarnessCatalogEntry[]>;
  listHarnessPage(query: z.infer<typeof HarnessListQuerySchema>): Promise<ListPage<HarnessCatalogEntry>>;
  currentRelease(): Promise<ReleaseManifest>;
  getPersona(personaId: string): Promise<Persona>;
  createPersona(persona: PersonaCreate): Promise<Persona>;
  updatePersona(personaId: string, persona: PersonaUpdate): Promise<Persona>;
  patchPersona(personaId: string, patch: PersonaPatch): Promise<Persona>;
  deletePersona(personaId: string): Promise<void>;
  uploadPersonaFile(digest: string, sizeBytes: number): Promise<PersonaFileUpload>;
  getPersonaFile(url: string, path: string): Promise<Blob>;
  putPersonaFile(upload: PersonaFileUpload, path: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  listCrews(query: CrewListQuery): Promise<CrewPage>;
  getCrew(crewId: string): Promise<Crew>;
  createCrew(crew: CrewCreate): Promise<Crew>;
  updateCrew(crewId: string, crew: CrewUpdate): Promise<Crew>;
  deleteCrew(crewId: string): Promise<void>;
  listSubscriptions(query: SubscriptionListQuery): Promise<SubscriptionPage>;
  getSubscription(subscriptionId: string): Promise<Subscription>;
  pauseSubscription(subscriptionId: string, message: string): Promise<Subscription>;
  resumeSubscription(subscriptionId: string): Promise<Subscription>;
  listArbiters(): Promise<Arbiter[]>;
  listArbiterPage(query: z.infer<typeof ArbiterListQuerySchema>): Promise<ListPage<Arbiter>>;
  getArbiter(arbiterId: string): Promise<Arbiter>;
  createArbiter(arbiter: ArbiterCreate): Promise<Arbiter>;
  updateArbiter(arbiterId: string, arbiter: ArbiterUpdate): Promise<Arbiter>;
  deleteArbiter(arbiterId: string): Promise<void>;
  listSecretSets(): Promise<SecretSet[]>;
  listSecretSetPage(query: z.infer<typeof SecretSetListQuerySchema>): Promise<ListPage<SecretSet>>;
  getSecretSet(secretSetId: string): Promise<SecretSet>;
  createSecretSet(secretSet: SecretSetCreate): Promise<SecretSet>;
  updateSecretSet(secretSetId: string, secretSet: SecretSetUpdate): Promise<SecretSet>;
  deleteSecretSet(secretSetId: string): Promise<void>;
  startGitHubConnection(returnUrl: string | null, gitHubAccountId: number | null): Promise<GitHubInstallStart>;
  deleteGitHubConnection(installationId: number): Promise<void>;
  listConnections(): Promise<ConnectionSummary[]>;
  listTenants(): Promise<Membership[]>;
  listDevicePage(query: z.infer<typeof DeviceListQuerySchema>): Promise<ListPage<Device>>;
  revokeDevice(deviceId: string): Promise<void>;
  listMembers(): Promise<Member[]>;
  listMemberPage(query: z.infer<typeof PrincipalListQuerySchema>): Promise<ListPage<Member>>;
  removeMember(principalId: string): Promise<void>;
  listInvitationPage(query: z.infer<typeof InvitationListQuerySchema>): Promise<ListPage<Invitation>>;
  createInvitation(invitation: InvitationCreate): Promise<InvitationCreated>;
  revokeInvitation(invitationId: string): Promise<void>;
  listOAuthGrants(): Promise<OAuthGrant[]>;
  planTenantConfig(body: TenantConfigPlanRequest): Promise<ConfigPlan>;
  applyTenantConfig(body: TenantConfigApply): Promise<ConfigPlan>;
  startClaudeSetup(secretSetId: string, harness: ClaudeSetupHarness): Promise<ClaudeSetup>;
  listClaudeSetups(secretSetId: string): Promise<ClaudeSetup[]>;
  getClaudeSetup(claudeSetupId: string): Promise<ClaudeSetup>;
  submitClaudeSetupCode(claudeSetupId: string, code: string): Promise<ClaudeSetup>;
  authorizeOpenRouter(body: OpenRouterAuthorizationStart): Promise<OpenRouterAuthorization>;
  getOpenRouterAuthorization(openRouterAuthorizationId: string): Promise<OpenRouterAuthorization>;
  signInToMistral(body: MistralSignInStart): Promise<MistralSignIn>;
  getMistralSignIn(mistralSignInId: string): Promise<MistralSignIn>;
  metricCatalog(window: MetricWindow): Promise<MetricCatalog>;
  queryMetric(metric: string, query: MetricSeriesQuery): Promise<MetricSeriesSet>;
  metricTurns(metric: string, query: MetricTurnQuery): Promise<MetricTurnPage>;
  getPushKey(): Promise<PushKey>;
  listPushSubscriptions(): Promise<PushSubscription[]>;
  createPushSubscription(body: PushSubscriptionCreate): Promise<PushSubscription>;
  deletePushSubscription(pushSubscriptionId: string): Promise<void>;
  listConnectors(): Promise<Connector[]>;
  listConnectorPage(query: z.infer<typeof ConnectorListQuerySchema>): Promise<ListPage<Connector>>;
  createConnector(auth: Connector["auth"], body: ConnectorCreate): Promise<Connector>;
  updateConnector(connector: Connector, body: ConnectorUpdate): Promise<Connector>;
  deleteConnector(connector: Connector): Promise<void>;
  setConnectorToken(connector: Connector, value: string): Promise<Connector>;
  clearConnectorCredential(connector: Connector): Promise<Connector>;
  authorizeConnector(connector: Connector): Promise<ConnectorAuthorization>;
  listEvents(query: EventQuery): Promise<EventPage>;
  followEvents(listener: EventListener): EventSubscription;
  listTriggers(): Promise<TriggerSummary[]>;
  listTriggerPage(query: z.infer<typeof TriggerListQuerySchema>): Promise<ListPage<TriggerSummary>>;
  getTrigger(triggerId: string): Promise<Trigger>;
  createTrigger(trigger: TriggerCreate): Promise<Trigger>;
  updateTrigger(triggerId: string, patch: TriggerPatch): Promise<Trigger>;
  deleteTrigger(triggerId: string): Promise<void>;
  pauseTrigger(triggerId: string): Promise<Trigger>;
  resumeTrigger(triggerId: string): Promise<Trigger>;
  testTrigger(test: TriggerTest): Promise<TriggerTestResult>;
}

export interface SignedInTenant {
  tenantId: string;
  tenantName: string;
  email: string;
}

export type SignInOutcome = { ok: true; tenantId: string; returnPath: string } | { ok: false; failure: Failure };

export interface AuthPort {
  signIn(returnPath: string): Promise<Failure>;
  finishSignIn(params: URLSearchParams): Promise<SignInOutcome>;
  signedInTenants(): SignedInTenant[];
  signOut(): Promise<Failure | null>;
}

export interface DashboardPorts {
  apiFor(tenantId: string): TumpelApi;
  apiOrigin: string;
  auth: AuthPort;
  reportIssueUrl: string;
  now(): number;
}
