import {
  type InvalidateQueryFilters,
  keepPreviousData,
  type QueryKey,
  type StaleTimeFunction,
  skipToken,
  type UseMutationResult,
  type UseQueryResult,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type {
  ClaudeSetup,
  ClaudeSetupHarness,
  GitHubRepositoryPath,
  Host,
  MetricSeriesQuery,
  MetricSeriesSet,
  MetricTurnPoint,
  MetricWindow,
  PersonaSummary,
  SessionView,
  TenantEvent,
  TriggerSummary,
  TurnSummary,
} from "./api/port.ts";
import { awaitsMemory } from "./box-memory.ts";
import { nextSetupReadIn } from "./claude-setup-reads.ts";
import { connectorsKey } from "./connectors.ts";
import { useClock, useTenantApi } from "./context.tsx";
import { crewKeys } from "./crew-queries.ts";
import { BUSY, sessionLabel } from "./fleet.ts";
import { followLiveQueries, type LiveEventsFailure } from "./live-queries.ts";
import { type MetricTurnOrder, turnsQuery } from "./metrics.ts";
import { prebuildKeys } from "./prebuild-queries.ts";
import { secretSetOptions, secretSetsOptions } from "./secret-set-queries.ts";
import { type SessionListFilterInput, sessionKey, sessionListKey, sessionListOptions } from "./session-list.ts";
import { addOlderTurns, isUnfinished, mayNeverHaveRun, sessionViewOptions } from "./session-view.ts";
import { SESSION_EVENTS } from "./smart-subscriptions.ts";
import { EMPTY_TRANSCRIPT } from "./transcript.ts";
import {
  isTranscriptKey,
  steersKey,
  steersOptions,
  transcriptOptions,
  turnOptions,
  turnTranscriptsKey,
} from "./transcript-queries.ts";
import { isRefusal, readKeptEvents } from "./triggers.ts";

const WAITING_TURN_MS = 5_000;

export const keys = {
  whoami: (tenantId: string) => [tenantId, "whoami"] as const,
  hosts: (tenantId: string) => [tenantId, "hosts"] as const,
  host: (tenantId: string, hostId: string) => [tenantId, "hosts", hostId] as const,
  hostUsage: (tenantId: string) => [tenantId, "hostUsage"] as const,
  harnessCatalog: (tenantId: string) => [tenantId, "harnessCatalog"] as const,
  release: (tenantId: string) => [tenantId, "release"] as const,
  sessionLifecycle: (tenantId: string) => [tenantId, "sessionLifecycle"] as const,
  subscriptionSettings: (tenantId: string) => [tenantId, "subscriptionSettings"] as const,
  limits: (tenantId: string) => [tenantId, "limits"] as const,
  deploymentLimits: (tenantId: string) => [tenantId, "deploymentLimits"] as const,
  sessionName: (tenantId: string, sessionId: string) => [tenantId, "sessionNames", sessionId] as const,
  personas: (tenantId: string) => [tenantId, "personas"] as const,
  persona: (tenantId: string, personaId: string) => [tenantId, "personas", personaId] as const,
  arbiters: (tenantId: string) => [tenantId, "arbiters"] as const,
  arbiter: (tenantId: string, arbiterId: string) => [tenantId, "arbiters", arbiterId] as const,
  session: sessionKey,
  sessionStatuses: (tenantId: string) => [...sessionListKey(tenantId), "statuses"] as const,
  subscription: (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId, "subscription"] as const,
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

type SharedReadAge<T> = StaleTimeFunction<T[], Error, T[], QueryKey>;

const loadedOnceWith =
  <T>(isNeeded: (item: T) => boolean): SharedReadAge<T> =>
  ({ state }) =>
    state.data?.some(isNeeded) === true ? Number.POSITIVE_INFINITY : 0;

export const useHosts = (tenantId: string, staleTime: number | SharedReadAge<Host> = 0) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.hosts(tenantId), queryFn: () => api.listHosts(), staleTime });
};

export const useSharedHosts = (tenantId: string, hostId: string | undefined) =>
  useHosts(
    tenantId,
    loadedOnceWith((host) => hostId === undefined || host.hostId === hostId),
  );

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
  return useInfiniteQuery({
    ...sessionListOptions(api, tenantId, filters),
    placeholderData: (shown, query) => (query?.queryKey[0] === tenantId ? shown : undefined),
  });
};

export const useSessionStatuses = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.sessionStatuses(tenantId), queryFn: () => api.listSessionStatuses() });
};

export const useSessionView = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  const clock = useClock();
  const isWaiting = (turn: TurnSummary): boolean => isUnfinished(turn) || awaitsMemory(turn, clock());
  return useQuery({
    ...sessionViewOptions(api, tenantId, sessionId),
    refetchInterval: ({ state: { data } }) =>
      data !== undefined && (BUSY.has(data.session.state) || data.turns.items.some(isWaiting))
        ? WAITING_TURN_MS
        : false,
  });
};

export const useOlderTurns = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (after: string) =>
      addOlderTurns(client, tenantId, sessionId, after, await api.listOlderTurns(sessionId, after)),
  });
};

export const useTurns = (tenantId: string, { session: { sessionId }, turns }: SessionView) => {
  const api = useTenantApi(tenantId);
  const client = useQueryClient();
  const { items, nextCursor } = turns;
  const { error, refetch } = useQuery({
    queryKey: [tenantId, "sessionLists", sessionId, "turns"],
    queryFn:
      nextCursor === null
        ? skipToken
        : async () => {
            const older = await api.listTurns(sessionId, nextCursor);
            return addOlderTurns(client, tenantId, sessionId, nextCursor, { items: older, nextCursor: null }).length;
          },
    gcTime: 0,
  });
  return { data: nextCursor === null ? items : undefined, error, refetch };
};

const useWholeList = <T>(
  tenantId: string,
  sessionId: string,
  name: "snapshots" | "credentialHandovers" | "stopFailures",
  { items, nextCursor }: { items: T[]; nextCursor: string | null },
  readRest: (sessionId: string, after: string) => Promise<T[]>,
) => {
  const rest = useQuery({
    queryKey: [tenantId, "sessionLists", sessionId, name, nextCursor],
    queryFn: nextCursor === null ? skipToken : () => readRest(sessionId, nextCursor),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const whole = useRef<T[]>(undefined);
  if (nextCursor === null) whole.current = items;
  else if (rest.data !== undefined) whole.current = [...items, ...rest.data];
  return { data: rest.isError ? undefined : whole.current, error: rest.error, refetch: rest.refetch };
};

export const useTurnReads = (tenantId: string, sessionId: string, turns: readonly TurnSummary[], compact: boolean) => {
  const api = useTenantApi(tenantId);
  const prompts = useQueries({ queries: turns.map(({ turnId }) => turnOptions(api, tenantId, turnId)) });
  const steers = useQueries({
    queries: compact
      ? turns.map((turn) => ({
          ...steersOptions(api, tenantId, turn.turnId),
          ...(turn.state === "Offered" && { enabled: false, initialData: [] }),
        }))
      : [],
  });
  const transcripts = useQueries({
    queries: turns.map((turn) => ({
      ...transcriptOptions(api, tenantId, sessionId, turn.turnId, compact),
      ...(mayNeverHaveRun(turn) && { enabled: false, initialData: { ...EMPTY_TRANSCRIPT, drained: true } }),
    })),
  });
  return turns.flatMap((_, index) => {
    const [prompt, transcript] = [prompts[index], transcripts[index]];
    if (prompt === undefined || transcript === undefined) return [];
    return [{ prompt, steers: steers[index], transcript }];
  });
};

export const useTurn = (tenantId: string, turnId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ ...turnOptions(api, tenantId, turnId), staleTime: 0 });
};

export const useSessionSubscription = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.subscription(tenantId, sessionId),
    queryFn: async () => {
      const newest = (await api.listSubscriptions({ sessionId, limit: 1 })).items[0];
      return newest === undefined ? null : api.getSubscription(newest.subscriptionId);
    },
  });
};

export const useSessionEvents = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: [...sessionKey(tenantId, sessionId), "events"],
    queryFn: () => readKeptEvents(api.listEvents, SESSION_EVENTS, { sessionId }),
  });
};

export const useSnapshots = (tenantId: string, { session, snapshots }: SessionView) =>
  useWholeList(tenantId, session.sessionId, "snapshots", snapshots, useTenantApi(tenantId).listSnapshots);

export const useCredentialHandovers = (tenantId: string, { session, credentialHandovers }: SessionView) =>
  useWholeList(
    tenantId,
    session.sessionId,
    "credentialHandovers",
    credentialHandovers,
    useTenantApi(tenantId).listCredentialHandovers,
  );

export const useStopFailures = (tenantId: string, { session, stopFailures }: SessionView) =>
  useWholeList(tenantId, session.sessionId, "stopFailures", stopFailures, useTenantApi(tenantId).listStopFailures);

export const useHarnessCatalog = (tenantId: string, staleTime = 0) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.harnessCatalog(tenantId), queryFn: () => api.listHarnessCatalog(), staleTime });
};

export const useSessionLifecycle = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.sessionLifecycle(tenantId), queryFn: () => api.getSessionLifecycle() });
};

export const useLimits = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.limits(tenantId), queryFn: () => api.getLimits() });
};

export const useDeploymentLimits = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.deploymentLimits(tenantId), queryFn: () => api.getDeploymentLimits() });
};

export const useSessionName = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.sessionName(tenantId, sessionId),
    queryFn: () => api.getSession(sessionId),
    select: sessionLabel,
    staleTime: Number.POSITIVE_INFINITY,
  });
};

export const useSubscriptionSettings = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.subscriptionSettings(tenantId),
    queryFn: () => api.getSubscriptionSettings(),
  });
};

export const usePersonas = (tenantId: string, staleTime: number | SharedReadAge<PersonaSummary> = 0) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.personas(tenantId), queryFn: () => api.listPersonas(), staleTime });
};

export const useSharedPersonas = (tenantId: string, personaId: string) =>
  usePersonas(
    tenantId,
    loadedOnceWith((persona) => persona.personaId === personaId),
  );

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

export const usePersona = (tenantId: string, personaId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: keys.persona(tenantId, personaId),
    queryFn: () => api.getPersona(personaId),
  });
};

export const useArbiters = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.arbiters(tenantId), queryFn: () => api.listArbiters() });
};

export const useArbiter = (tenantId: string, arbiterId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.arbiter(tenantId, arbiterId), queryFn: () => api.getArbiter(arbiterId) });
};

export const useConnectors = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: keys.connectors(tenantId), queryFn: () => api.listConnectors() });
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

export const triggerKeys = {
  list: (tenantId: string) => [tenantId, "triggers"] as const,
  trigger: (tenantId: string, triggerId: string) => [tenantId, "triggers", triggerId] as const,
  refused: (tenantId: string, triggerId: string | null) => [tenantId, "refusedStarts", triggerId ?? "all"] as const,
};

export const useTriggers = (tenantId: string, staleTime: number | SharedReadAge<TriggerSummary> = 0) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: triggerKeys.list(tenantId), queryFn: () => api.listTriggers(), staleTime });
};

export const useSharedTriggers = (tenantId: string, triggerId: string) =>
  useTriggers(
    tenantId,
    loadedOnceWith((trigger) => trigger.triggerId === triggerId),
  );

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
    queryFn: () => readKeptEvents(api.listEvents, ["TriggerStartRefused"], triggerId === null ? {} : { triggerId }),
  });
};

export const memberKeys = {
  tenants: (tenantId: string) => [tenantId, "tenants"] as const,
  members: (tenantId: string) => [tenantId, "members"] as const,
  invitations: (tenantId: string) => [tenantId, "invitations"] as const,
  devices: (tenantId: string) => [tenantId, "devices"] as const,
  push: (tenantId: string) => [tenantId, "push-subscriptions"] as const,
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

export const metricKeys = {
  catalog: (tenantId: string, window: MetricWindow) => [tenantId, "metrics", "catalog", window] as const,
  series: (tenantId: string, metric: string, query: MetricSeriesQuery) =>
    [tenantId, "metrics", metric, "series", query] as const,
  turns: (
    tenantId: string,
    metric: string,
    window: MetricWindow,
    filter: readonly string[],
    order: MetricTurnOrder | undefined,
  ) => [tenantId, "metrics", metric, "turns", window, filter, order] as const,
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
  order?: MetricTurnOrder,
) => {
  const api = useTenantApi(tenantId);
  return useInfiniteQuery({
    queryKey: metricKeys.turns(tenantId, metric, window, filter, order),
    queryFn: ({ pageParam }) => api.metricTurns(metric, turnsQuery(window, filter, pageParam, order)),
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

const staleSession = (tenantId: string, sessionId: string): InvalidateQueryFilters => ({
  queryKey: keys.session(tenantId, sessionId),
  predicate: ({ queryKey }) => !isTranscriptKey(queryKey),
});

const staleQueriesOf = (tenantId: string, event: TenantEvent): InvalidateQueryFilters[] => {
  if (isRefusal(event)) {
    return [
      { queryKey: [tenantId, "refusedStarts"] },
      ...(event.sessionId === undefined ? [] : [staleSession(tenantId, event.sessionId)]),
    ];
  }
  if (event.event === "PrebuildDone" || event.event === "PrebuildFailed" || event.event === "PrebuildStartRefused") {
    return [{ queryKey: prebuildKeys.all(tenantId) }];
  }
  if (event.event === "SubscriptionPaused" || event.event === "SubscriptionEnded") {
    return [{ queryKey: crewKeys.work(tenantId) }, { queryKey: keys.subscription(tenantId, event.sessionId) }];
  }
  if (event.event === "SoftLimitPassed" || event.event === "UsageNearLimit") {
    return [{ queryKey: keys.limits(tenantId) }];
  }
  if ("sessionId" in event) {
    return [
      { queryKey: crewKeys.workSessions(tenantId) },
      staleSession(tenantId, event.sessionId),
      ...(event.event === "WakeTriggersNearLimit" ? [{ queryKey: keys.limits(tenantId) }] : []),
      ...("turnId" in event
        ? [
            { queryKey: steersKey(tenantId, event.turnId) },
            { queryKey: turnTranscriptsKey(tenantId, event.sessionId, event.turnId) },
          ]
        : []),
    ];
  }
  if ("hostId" in event) return [{ queryKey: keys.hosts(tenantId) }, { queryKey: keys.hostUsage(tenantId) }];
  return [];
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
