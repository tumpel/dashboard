import {
  hashKey,
  type InfiniteData,
  keepPreviousData,
  queryOptions,
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { CrewPage, Subscription, SubscriptionPage, SubscriptionSummary, TumpelApi } from "./api/port.ts";
import { useTenantApi } from "./context.tsx";
import { crewKeys, orderOpenWork, type WorkState } from "./crew-work.ts";
import { pauseOptions } from "./queries.ts";
import { sessionKey, sessionOptions } from "./session-list.ts";

const CREW_PAGE_SIZE = 20;
const WORK_PAGE_SIZE = 10;

export const useCrews = (tenantId: string, search: string) => {
  const api = useTenantApi(tenantId);
  return useInfiniteQuery({
    queryKey: crewKeys.found(tenantId, search),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam: after }) =>
      api.listCrews({ limit: CREW_PAGE_SIZE, after, ...(search !== "" && { search }) }),
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
    select: (data: InfiniteData<CrewPage>) => data.pages.flatMap((page) => page.items),
  });
};

export const useCrew = (tenantId: string, crewId: string | undefined) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: crewKeys.crew(tenantId, crewId),
    queryFn: crewId === undefined ? skipToken : () => api.getCrew(crewId),
  });
};

export const useCrewWork = (tenantId: string, crewId: string, state: WorkState, enabled = true) => {
  const api = useTenantApi(tenantId);
  return useInfiniteQuery({
    queryKey: crewKeys.workOf(tenantId, crewId, state),
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam: after }) => api.listSubscriptions({ crewId, state, limit: WORK_PAGE_SIZE, after }),
    getNextPageParam: (page) => page.nextCursor,
    select: (data: InfiniteData<SubscriptionPage>) => data.pages.flatMap((page) => page.items),
  });
};

export const useOpenWork = (tenantId: string, crewId: string, enabled = true) => {
  const paused = useCrewWork(tenantId, crewId, "Paused", enabled);
  const active = useCrewWork(tenantId, crewId, "Active", enabled);
  const lists = [paused, active];
  return {
    lists,
    failed: lists.find((list) => list.isError && list.data === undefined),
    data: paused.data === undefined || active.data === undefined ? undefined : orderOpenWork(paused.data, active.data),
    more: lists.some((list) => list.hasNextPage),
  };
};

const workItemOptions = (api: TumpelApi, tenantId: string, subscriptionId: string | undefined) =>
  queryOptions({
    queryKey: crewKeys.workItem(tenantId, subscriptionId),
    queryFn: subscriptionId === undefined ? skipToken : () => api.getSubscription(subscriptionId),
  });

export const useWorkItem = (tenantId: string, subscriptionId: string | undefined) =>
  useQuery(workItemOptions(useTenantApi(tenantId), tenantId, subscriptionId));

export const useOpenFailedSessions = (tenantId: string, enabled: boolean) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: crewKeys.openFailedSessions(tenantId),
    enabled,
    queryFn: () => api.listSessions({ archived: false, failed: true }),
  });
};

const workSessionsOptions = (api: TumpelApi, tenantId: string, crewTags: readonly string[], failed: boolean) =>
  queryOptions({
    queryKey: [...crewKeys.workSessionsOf(tenantId, crewTags), failed],
    queryFn: crewTags.length > 0 ? () => api.listSessions({ tag: [...crewTags], archived: false, failed }) : skipToken,
  });

export const useWorkSessions = (tenantId: string, crewTags: readonly string[], failed: boolean) =>
  useQuery(workSessionsOptions(useTenantApi(tenantId), tenantId, crewTags, failed));

export const useOpenCardsLoaded = (tenantId: string, openCards: readonly SubscriptionSummary[]): boolean => {
  const api = useTenantApi(tenantId);
  const reads = openCards.flatMap((work) => [
    sessionOptions(api, tenantId, work.sessionId),
    ...(work.progress === undefined ? [] : [workItemOptions(api, tenantId, work.subscriptionId)]),
    ...(work.state === "Ended"
      ? []
      : [true, false].map((failed) => workSessionsOptions(api, tenantId, work.crewTags, failed))),
    ...(work.state === "Paused" ? [pauseOptions(api, tenantId, work)] : []),
  ]);
  return useQueries({
    queries: [
      ...new Map(
        reads.map((read) => [hashKey(read.queryKey), { ...read, refetchOnMount: false, retryOnMount: false }]),
      ).values(),
    ],
    combine: (results) => !results.some(({ isLoading }) => isLoading),
  });
};

const useWorkChange = <T>(tenantId: string, change: (input: T) => Promise<Subscription>, onChanged?: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (changed) => {
      queryClient.setQueryData(crewKeys.workItem(tenantId, changed.subscriptionId), changed);
      void queryClient.invalidateQueries({ queryKey: crewKeys.crewWork(tenantId, changed.crewId) });
      void queryClient.invalidateQueries({ queryKey: sessionKey(tenantId, changed.sessionId) });
      onChanged?.();
    },
  });
};

export const usePauseWork = (tenantId: string, subscriptionId: string, onPaused: () => void) => {
  const api = useTenantApi(tenantId);
  return useWorkChange(tenantId, (message: string) => api.pauseSubscription(subscriptionId, message), onPaused);
};

export const useResumeWork = (tenantId: string, subscriptionId: string) => {
  const api = useTenantApi(tenantId);
  return useWorkChange(tenantId, () => api.resumeSubscription(subscriptionId));
};
