import {
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { CrewPage, Subscription, SubscriptionPage, SubscriptionState } from "./api/port.ts";
import { useTenantApi } from "./context.tsx";
import { sessionOptions } from "./session-list.ts";

const CREW_PAGE_SIZE = 20;
const WORK_PAGE_SIZE = 10;

type WorkState = Exclude<SubscriptionState, "Unrecognised">;

export const crewKeys = {
  crews: (tenantId: string) => [tenantId, "crews"] as const,
  crew: (tenantId: string, crewId: string) => [tenantId, "crews", crewId] as const,
  found: (tenantId: string, search: string) => [tenantId, "crews", "search", search] as const,
  work: (tenantId: string) => [tenantId, "work"] as const,
  crewWork: (tenantId: string, crewId: string | undefined) => [tenantId, "work", "crew", crewId] as const,
  workOf: (tenantId: string, crewId: string, state: WorkState) => [tenantId, "work", "crew", crewId, state] as const,
  workItem: (tenantId: string, subscriptionId: string) => [tenantId, "work", "item", subscriptionId] as const,
  workSessions: (tenantId: string) => [tenantId, "workSessions"] as const,
  workSessionsOf: (tenantId: string, crewTags: readonly string[]) => [tenantId, "workSessions", crewTags] as const,
};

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

export const useCrew = (tenantId: string, crewId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: crewKeys.crew(tenantId, crewId), queryFn: () => api.getCrew(crewId) });
};

export const useCrewName = (tenantId: string, crewId: string | undefined): string | undefined => {
  const api = useTenantApi(tenantId);
  const crew = useQuery({
    queryKey: crewKeys.crew(tenantId, crewId ?? ""),
    queryFn: () => api.getCrew(crewId ?? ""),
    enabled: crewId !== undefined,
  });
  return crew.data?.name;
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
    data: paused.data === undefined || active.data === undefined ? undefined : [...paused.data, ...active.data],
    more: lists.some((list) => list.hasNextPage),
  };
};

export const useWorkSessions = (tenantId: string, crewTags: string[], failed: boolean, enabled: boolean) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: [...crewKeys.workSessionsOf(tenantId, crewTags), failed],
    enabled: enabled && crewTags.length > 0,
    queryFn: () => api.listSessions({ tag: crewTags, archived: false, failed }),
  });
};

export const useWorkItem = (tenantId: string, subscriptionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: crewKeys.workItem(tenantId, subscriptionId),
    queryFn: () => api.getSubscription(subscriptionId),
  });
};

export const useForeman = (tenantId: string, sessionId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery(sessionOptions(api, tenantId, sessionId));
};

const useWorkChange = <T>(tenantId: string, change: (input: T) => Promise<Subscription>, onChanged: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (changed) => {
      queryClient.setQueryData(crewKeys.workItem(tenantId, changed.subscriptionId), changed);
      void queryClient.invalidateQueries({ queryKey: crewKeys.crewWork(tenantId, changed.crewId) });
      onChanged();
    },
  });
};

export const usePauseWork = (tenantId: string, subscriptionId: string, onPaused: () => void) => {
  const api = useTenantApi(tenantId);
  return useWorkChange(tenantId, (message: string) => api.pauseSubscription(subscriptionId, message), onPaused);
};

export const useResumeWork = (tenantId: string, subscriptionId: string, onResumed: () => void) => {
  const api = useTenantApi(tenantId);
  return useWorkChange(tenantId, () => api.resumeSubscription(subscriptionId), onResumed);
};
