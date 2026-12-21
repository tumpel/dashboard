import {
  type InvalidateQueryFilters,
  keepPreviousData,
  skipToken,
  type UseMutationResult,
  type UseQueryResult,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type {
  ClaudeSetup,
  ClaudeSetupHarness,
  GitHubRepositoryPath,
  MetricSeriesQuery,
  MetricSeriesSet,
  MetricTurnPoint,
  MetricWindow,
  PrebuildTemplateVersion,
  Session,
  TenantEvent,
  TurnSummary,
} from "./api/port.ts";
import { nextSetupReadIn } from "./claude-setup-reads.ts";
import { connectorsKey, connectorsOptions, type PendingAuthorization } from "./connectors.ts";
import { useTenantApi } from "./context.tsx";
import { followLiveQueries, type LiveEventsFailure } from "./live-queries.ts";
import { turnsQuery } from "./metrics.ts";
import {
  latestPrebuildsOptions,
  prebuildFailureOptions,
  prebuildKeys,
  prebuildListOptions,
  prebuildTemplateOptions,
  prebuildTemplatesOptions,
  repositoryConfigOptions,
  templatePreviewOptions,
  templatePullRequestOptions,
} from "./prebuild-queries.ts";
import type { PrebuildListState } from "./prebuild-rows.ts";
import { secretSetOptions, secretSetsOptions } from "./secret-set-queries.ts";
import { type SessionListFilterInput, sessionKey, sessionListOptions } from "./session-list.ts";
import { readStepNotices, type StepNoticeFeed, stepNoticesKey } from "./step-notices.ts";
import { transcriptKey, transcriptOptions } from "./transcript-queries.ts";
import { isRefusal, readRefusedStarts } from "./triggers.ts";

const POLL_MS = 2_000;
const TAB_POLL_MS = 5_000;
const ACTIVE_SESSION_STATES: ReadonlySet<Session["state"]> = new Set(["Queued", "Starting", "Running", "Stopping"]);
const TERMINAL_SESSION_STATES: ReadonlySet<Session["state"]> = new Set(["Archived"]);
const IN_FLIGHT_TURN_STATES: ReadonlySet<TurnSummary["state"]> = new Set(["Offered", "Running"]);

export const keys = {
  whoami: (tenantId: string) => [tenantId, "whoami"] as const,
  hosts: (tenantId: string) => [tenantId, "hosts"] as const,
  host: (tenantId: string, hostId: string) => [tenantId, "hosts", hostId] as const,
  hostUsage: (tenantId: string) => [tenantId, "hostUsage"] as const,
  harnessCatalog: (tenantId: string) => [tenantId, "harnessCatalog"] as const,
  harnessPins: (tenantId: string) => [tenantId, "harnessPins"] as const,
  release: (tenantId: string) => [tenantId, "release"] as const,
  personas: (tenantId: string) => [tenantId, "personas"] as const,
  persona: (tenantId: string, personaId: string) => [tenantId, "personas", personaId] as const,
  crews: (tenantId: string) => [tenantId, "crews"] as const,
  crew: (tenantId: string, crewId: string) => [tenantId, "crews", crewId] as const,
  arbiters: (tenantId: string) => [tenantId, "arbiters"] as const,
  arbiter: (tenantId: string, arbiterId: string) => [tenantId, "arbiters", arbiterId] as const,
  session: sessionKey,
  stepNotices: stepNoticesKey,
  turns: (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId, "turns"] as const,
  turn: (tenantId: string, turnId: string) => [tenantId, "turns", turnId] as const,
  transcript: transcriptKey,
  snapshots: (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId, "snapshots"] as const,
  handovers: (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId, "handovers"] as const,
  stopFailures: (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId, "stopFailures"] as const,
  github: (tenantId: string) => [tenantId, "githubConnection"] as const,
  githubInstallations: (tenantId: string) => [tenantId, "githubInstallations"] as const,
  githubAccounts: (tenantId: string) => [tenantId, "githubAccounts"] as const,
  oauthGrants: (tenantId: string) => [tenantId, "oauthGrants"] as const,
  claudeSetup: (tenantId: string, claudeSetupId: string) => [tenantId, "claudeSetups", claudeSetupId] as const,
  claudeSetups: (tenantId: string, secretSetId: string) =>
    [tenantId, "secretSets", secretSetId, "claudeSetups"] as const,
  connectors: connectorsKey,
  repositories: (tenantId: string) => [tenantId, "githubRepositories"] as const,
  issues: (tenantId: string, owner: string, name: string) =>
    [tenantId, "githubRepositories", owner, name, "issues"] as const,
};

export interface ClaudeSetupFlow {
  tenantId: string;
  harness: ClaudeSetupHarness;
  start: UseMutationResult<ClaudeSetup, Error, void>;
  read: UseQueryResult<ClaudeSetup>;
  resume: UseQueryResult<ClaudeSetup[]>;
  active: boolean;
  close: () => void;
}

type ClaudeSetupChoice = { kind: "Resuming" } | { kind: "Idle" } | { kind: "Chosen"; claudeSetupId: string };

export const useClaudeSetup = (
  tenantId: string,
  secretSetId: string,
  harness: ClaudeSetupHarness = "ClaudeCode",
): ClaudeSetupFlow => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<ClaudeSetupChoice>({ kind: "Resuming" });
  const claudeSetupId = choice.kind === "Chosen" ? choice.claudeSetupId : null;
  const resume = useQuery({
    queryKey: keys.claudeSetups(tenantId, secretSetId),
    queryFn: () => api.listClaudeSetups(secretSetId),
    enabled: choice.kind === "Resuming",
  });
  const running = resume.data?.find((setup) => setup.harness === harness);
  useEffect(() => {
    if (choice.kind !== "Resuming" || running === undefined) return;
    queryClient.setQueryData(keys.claudeSetup(tenantId, running.claudeSetupId), running);
    setChoice({ kind: "Chosen", claudeSetupId: running.claudeSetupId });
  }, [choice, running, queryClient, tenantId]);
  const start = useMutation({
    onMutate: () => setChoice({ kind: "Idle" }),
    mutationFn: () => api.startClaudeSetup(secretSetId, harness),
    onSuccess: (setup) => {
      queryClient.setQueryData(keys.claudeSetup(tenantId, setup.claudeSetupId), setup);
      setChoice({ kind: "Chosen", claudeSetupId: setup.claudeSetupId });
    },
  });
  const read = useQuery({
    queryKey: keys.claudeSetup(tenantId, claudeSetupId ?? ""),
    queryFn: claudeSetupId === null ? skipToken : () => api.getClaudeSetup(claudeSetupId),
    refetchInterval: (query) => nextSetupReadIn(query.state),
  });
  return {
    tenantId,
    harness,
    start,
    read,
    resume,
    active: !start.isIdle || claudeSetupId !== null || (choice.kind === "Resuming" && resume.isError),
    close: () => {
      start.reset();
      setChoice({ kind: "Idle" });
    },
  };
};

export const useWhoami = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.whoami(tenantId),
    queryFn: () => api.whoami(),
    staleTime: Number.POSITIVE_INFINITY,
  });
};

export const useOwner = (tenantId: string): boolean => useWhoami(tenantId).data?.principal.role === "Owner";

export const useHosts = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.hosts(tenantId), queryFn: () => api.listHosts() });
};

export const useHost = (tenantId: string, hostId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.host(tenantId, hostId), queryFn: () => api.getHost(hostId) });
};

export const useHostUsage = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.hostUsage(tenantId), queryFn: () => api.listHostUsage() });
};

export const useSessions = (tenantId: string, filters: SessionListFilterInput = {}) => {
  const api = useTenantApi(tenantId);
  return useInfiniteQuery(sessionListOptions(api, tenantId, filters));
};

export const useSession = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.session(tenantId, sessionId),
    queryFn: () => api.getSession(sessionId),
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      if (state === undefined || TERMINAL_SESSION_STATES.has(state)) return false;
      return ACTIVE_SESSION_STATES.has(state) ? POLL_MS : TAB_POLL_MS;
    },
  });
};

export const useStepNotices = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const queryKey = keys.stepNotices(tenantId, sessionId);
  return useQuery({
    queryKey,
    queryFn: () => readStepNotices(api.listEvents, sessionId, queryClient.getQueryData<StepNoticeFeed>(queryKey)),
  });
};

export const useTurns = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.turns(tenantId, sessionId),
    queryFn: () => api.listTurns(sessionId),
    refetchInterval: (query) =>
      (query.state.data ?? []).some((turn) => IN_FLIGHT_TURN_STATES.has(turn.state)) ? POLL_MS : TAB_POLL_MS,
  });
};

export const useSnapshots = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.snapshots(tenantId, sessionId),
    queryFn: () => api.listSnapshots(sessionId),
    refetchInterval: TAB_POLL_MS,
  });
};

export const useCredentialHandovers = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.handovers(tenantId, sessionId),
    queryFn: () => api.listCredentialHandovers(sessionId),
    refetchInterval: TAB_POLL_MS,
  });
};

export const useStopFailures = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.stopFailures(tenantId, sessionId),
    queryFn: () => api.listStopFailures(sessionId),
    refetchInterval: TAB_POLL_MS,
  });
};

export const useHarnessCatalog = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.harnessCatalog(tenantId), queryFn: () => api.listHarnessCatalog() });
};

export const useHarnessPins = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.harnessPins(tenantId), queryFn: () => api.listHarnessPins() });
};

export const usePersonas = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.personas(tenantId), queryFn: () => api.listPersonas() });
};

export const useGitHubConnection = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.github(tenantId), queryFn: () => api.getGitHubConnection() });
};

export const useGitHubInstallations = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.githubInstallations(tenantId), queryFn: () => api.listGitHubInstallations() });
};

export const useRepositories = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.repositories(tenantId), queryFn: () => api.listRepositories() });
};

export const useIssues = (tenantId: string, repository: GitHubRepositoryPath | null) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.issues(tenantId, repository?.owner ?? "", repository?.name ?? ""),
    queryFn: repository === null ? skipToken : () => api.listIssues(repository),
  });
};

export const useTurn = (tenantId: string, turnId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.turn(tenantId, turnId), queryFn: () => api.getTurn(turnId), staleTime: Infinity });
};

export const usePersona = (tenantId: string, personaId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.persona(tenantId, personaId),
    queryFn: () => api.getPersona(personaId),
  });
};

export const useCrews = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.crews(tenantId), queryFn: () => api.listCrews() });
};

export const useCrew = (tenantId: string, crewId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.crew(tenantId, crewId), queryFn: () => api.getCrew(crewId) });
};

export const useArbiters = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.arbiters(tenantId), queryFn: () => api.listArbiters() });
};

export const useArbiter = (tenantId: string, arbiterId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.arbiter(tenantId, arbiterId), queryFn: () => api.getArbiter(arbiterId) });
};

export const useConnectors = (tenantId: string, awaiting: PendingAuthorization | null = null) => {
  const api = useTenantApi(tenantId);
  return useQuery(connectorsOptions(api, tenantId, awaiting));
};

export const connectionKeys = {
  list: (tenantId: string) => [tenantId, "connections"] as const,
};

export const useConnections = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: connectionKeys.list(tenantId), queryFn: () => api.listConnections() });
};

export const useSecretSets = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery(secretSetsOptions(api, tenantId));
};

export const useSecretSet = (tenantId: string, secretSetId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery(secretSetOptions(api, tenantId, secretSetId));
};

export const usePrebuildFailure = (tenantId: string, prebuildId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery(prebuildFailureOptions(api, tenantId, prebuildId));
};

export const useLatestPrebuilds = (tenantId: string, state: PrebuildListState | null) => {
  const api = useTenantApi(tenantId);
  return useQuery(latestPrebuildsOptions(api, tenantId, state));
};

export const usePrebuilds = (tenantId: string, repository: string) => {
  const api = useTenantApi(tenantId);
  return useQuery(prebuildListOptions(api, tenantId, repository));
};

export const usePrebuildTemplates = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery(prebuildTemplatesOptions(api, tenantId));
};

export const usePrebuildTemplate = (tenantId: string, prebuildTemplateId: string, prebuildTemplateVersion: number) => {
  const api = useTenantApi(tenantId);
  return useQuery(prebuildTemplateOptions(api, tenantId, prebuildTemplateId, prebuildTemplateVersion));
};

export const useRepositoryConfig = (tenantId: string, repository: string, personaId: string | null) => {
  const api = useTenantApi(tenantId);
  return useQuery(repositoryConfigOptions(api, tenantId, repository, personaId));
};

export const useTemplatePreview = (
  tenantId: string,
  repository: string,
  personaId: string | null,
  template: PrebuildTemplateVersion | undefined,
) => {
  const api = useTenantApi(tenantId);
  return useQuery(templatePreviewOptions(api, tenantId, repository, personaId, template));
};

export const useTemplatePullRequest = (tenantId: string, repository: string) => {
  const api = useTenantApi(tenantId);
  return useQuery(templatePullRequestOptions(api, tenantId, repository));
};

export const triggerKeys = {
  list: (tenantId: string) => [tenantId, "triggers"] as const,
  trigger: (tenantId: string, triggerId: string) => [tenantId, "triggers", triggerId] as const,
  refused: (tenantId: string, triggerId: string | null) => [tenantId, "refusedStarts", triggerId ?? "all"] as const,
};

export const useTriggers = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: triggerKeys.list(tenantId), queryFn: () => api.listTriggers() });
};

export const useTrigger = (tenantId: string, triggerId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: triggerKeys.trigger(tenantId, triggerId),
    queryFn: () => api.getTrigger(triggerId),
  });
};

export const useRefusedStarts = (tenantId: string, triggerId: string | null) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: triggerKeys.refused(tenantId, triggerId),
    queryFn: () => readRefusedStarts(api.listEvents, triggerId),
  });
};

export const memberKeys = {
  tenants: (tenantId: string) => [tenantId, "tenants"] as const,
  members: (tenantId: string) => [tenantId, "members"] as const,
  invitations: (tenantId: string) => [tenantId, "invitations"] as const,
  devices: (tenantId: string) => [tenantId, "devices"] as const,
  push: (tenantId: string) => [tenantId, "push-subscriptions"] as const,
  sessionLifecycle: (tenantId: string) => [tenantId, "sessionLifecycle"] as const,
};

export const useTenants = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: memberKeys.tenants(tenantId),
    queryFn: () => api.listTenants(),
    staleTime: Number.POSITIVE_INFINITY,
  });
};

export const useMembers = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: memberKeys.members(tenantId), queryFn: () => api.listMembers() });
};

export const useInvitations = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: memberKeys.invitations(tenantId), queryFn: () => api.listInvitations() });
};

export const metricKeys = {
  catalog: (tenantId: string, window: MetricWindow) => [tenantId, "metrics", "catalog", window] as const,
  series: (tenantId: string, metric: string, query: MetricSeriesQuery) =>
    [tenantId, "metrics", metric, "series", query] as const,
  turns: (tenantId: string, metric: string, window: MetricWindow, filter: readonly string[]) =>
    [tenantId, "metrics", metric, "turns", window, filter] as const,
  sessionPoints: (tenantId: string, sessionId: string, metric: string, window: MetricWindow) =>
    [tenantId, "metrics", metric, "session", sessionId, window] as const,
};

export const useMetricCatalog = (tenantId: string, window: MetricWindow) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: metricKeys.catalog(tenantId, window),
    queryFn: () => api.metricCatalog(window),
    placeholderData: keepPreviousData,
  });
};

export const useMetricSeries = (tenantId: string, metric: string | null, query: MetricSeriesQuery) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: metricKeys.series(tenantId, metric ?? "", query),
    queryFn: metric === null ? skipToken : () => api.queryMetric(metric, query),
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === metric ? previous : undefined),
  });
};

export const useMetricSeriesList = (tenantId: string, specs: { metric: string | null; query: MetricSeriesQuery }[]) => {
  const api = useTenantApi(tenantId);
  return useQueries({
    queries: specs.map(({ metric, query }) => ({
      queryKey: metricKeys.series(tenantId, metric ?? "", query),
      queryFn: metric === null ? skipToken : () => api.queryMetric(metric, query),
      placeholderData: (previous: MetricSeriesSet | undefined) => previous,
    })),
  });
};

export const useMetricTurns = (
  tenantId: string,
  metric: string,
  window: MetricWindow,
  filter: readonly string[],
  enabled: boolean,
) => {
  const api = useTenantApi(tenantId);
  return useInfiniteQuery({
    queryKey: metricKeys.turns(tenantId, metric, window, filter),
    queryFn: ({ pageParam }) => api.metricTurns(metric, turnsQuery(window, filter, pageParam)),
    initialPageParam: "",
    getNextPageParam: (page) => (page.finished ? undefined : page.cursor),
    enabled,
  });
};

export const useSessionPoints = (
  tenantId: string,
  sessionId: string,
  metric: string,
  window: MetricWindow,
  enabled: boolean,
) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: metricKeys.sessionPoints(tenantId, sessionId, metric, window),
    queryFn: enabled
      ? async () => {
          const points: MetricTurnPoint[] = [];
          let cursor = "";
          for (;;) {
            const page = await api.metricTurns(metric, { ...window, sessionId, ...(cursor !== "" && { cursor }) });
            points.push(...page.points);
            if (page.finished) return points;
            cursor = page.cursor;
          }
        }
      : skipToken,
  });
};

const staleQueriesOf = (tenantId: string, event: TenantEvent): InvalidateQueryFilters[] => {
  if (isRefusal(event)) return [{ queryKey: [tenantId, "refusedStarts"] }];
  if (event.event === "SessionStepScheduled") {
    return [
      { queryKey: keys.session(tenantId, event.sessionId), exact: true },
      { queryKey: keys.stepNotices(tenantId, event.sessionId), exact: true },
    ];
  }
  if (event.event === "TurnStarted" || event.event === "SessionArchived") {
    return [{ queryKey: keys.session(tenantId, event.sessionId), exact: true }];
  }
  if ("sessionId" in event) return [];
  if ("hostId" in event) return [{ queryKey: keys.hosts(tenantId) }, { queryKey: keys.hostUsage(tenantId) }];
  return [{ queryKey: prebuildKeys.all(tenantId) }];
};

export const useLiveEvents = (tenantId: string): LiveEventsFailure | null => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<LiveEventsFailure | null>(null);
  useEffect(() => {
    setFailure(null);
    return followLiveQueries(
      queryClient,
      tenantId,
      (listener) => api.followEvents(listener),
      (event) => staleQueriesOf(tenantId, event),
      { queryKey: [tenantId] },
      setFailure,
    );
  }, [api, queryClient, tenantId]);
  return failure;
};

export const useTranscript = (tenantId: string, sessionId: string, turnId: string, compact: boolean) => {
  const api = useTenantApi(tenantId);
  return useQuery(transcriptOptions(api, tenantId, sessionId, turnId, compact));
};
