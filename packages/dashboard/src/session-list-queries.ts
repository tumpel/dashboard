import {
  focusManager,
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  type QueryKey,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { SESSION_PAGE_SIZE, type Session, type TumpelApi } from "./api/port.ts";
import { sessionHostId } from "./fleet.ts";
import { readBudgetFor } from "./read-budget.ts";

interface SessionPage {
  sessions: Session[];
  after?: string;
}

const SESSION_CATCH_UP_MS = 1_000;

export type SessionListPager = {
  hasNextPage: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => Promise<unknown>;
};

export const useSessionListCatchUp = (list: SessionListPager): void => {
  const budget = readBudgetFor(useQueryClient());
  const focused = useSyncExternalStore(
    focusManager.subscribe,
    () => focusManager.isFocused(),
    () => true,
  );
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = list;
  useEffect(() => {
    if (!focused || !hasNextPage || isFetching || isFetchNextPageError) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = (): void => {
      const now = Date.now();
      if (!budget.hasRoom(now)) {
        timer = setTimeout(fire, budget.waitMs(now));
        return;
      }
      budget.spend(now);
      void fetchNextPage();
    };
    timer = setTimeout(fire, SESSION_CATCH_UP_MS);
    return () => clearTimeout(timer);
  }, [focused, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, budget]);
};

export const sessionListsKey = (tenantId: string) => [tenantId, "sessionList"] as const;

export const sessionKey = (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId] as const;

export const isSessionList = ({ queryKey }: { queryKey: QueryKey }): boolean => queryKey[1] === "sessionList";

export type SessionListFilters = {
  state: readonly Session["state"][];
  hostId: string | null;
  triggerId: string | null;
  personaId: string | null;
  q: string | null;
  order: "NewestFirst" | "OldestFirst";
};

export const NO_SESSION_FILTERS: SessionListFilters = {
  state: [],
  hostId: null,
  triggerId: null,
  personaId: null,
  q: null,
  order: "NewestFirst",
};

export const sessionListOptions = (
  api: Pick<TumpelApi, "listSessions">,
  tenantId: string,
  filters: SessionListFilters,
) =>
  infiniteQueryOptions({
    queryKey: [
      ...sessionListsKey(tenantId),
      [...filters.state],
      filters.hostId,
      filters.triggerId,
      filters.personaId,
      filters.q,
      filters.order,
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<SessionPage> => {
      const sessions = await api.listSessions({
        ...(filters.state.length === 0 ? {} : { state: [...filters.state] }),
        ...(filters.hostId === null ? {} : { hostId: filters.hostId }),
        ...(filters.triggerId === null ? {} : { triggerId: filters.triggerId }),
        ...(filters.personaId === null ? {} : { personaId: filters.personaId }),
        ...(filters.q === null || filters.q === "" ? {} : { q: filters.q }),
        order: filters.order,
        ...(pageParam === undefined ? {} : { after: pageParam }),
      });
      return { sessions, after: sessions.length === SESSION_PAGE_SIZE ? sessions.at(-1)?.sessionId : undefined };
    },
    getNextPageParam: (page, _pages, _param, params) => (params.includes(page.after) ? undefined : page.after),
    select: (data) => {
      const sessions = new Map<string, Session>();
      for (const page of data.pages) {
        for (const session of page.sessions) {
          const previous = sessions.get(session.sessionId);
          if (previous === undefined || previous.updatedAt < session.updatedAt)
            sessions.set(session.sessionId, session);
        }
      }
      return [...sessions.values()];
    },
    staleTime: Infinity,
  });

const listFilterAt = (queryKey: QueryKey, index: number): unknown => queryKey[index];

const matchesListFilters = (queryKey: QueryKey, session: Session): boolean => {
  const states = listFilterAt(queryKey, 2);
  if (Array.isArray(states) && states.length > 0 && !states.includes(session.state)) return false;
  const hostId = listFilterAt(queryKey, 3);
  if (typeof hostId === "string" && sessionHostId(session) !== hostId) return false;
  const triggerId = listFilterAt(queryKey, 4);
  if (
    typeof triggerId === "string" &&
    (session.startedBy.kind !== "Trigger" || session.startedBy.triggerId !== triggerId)
  )
    return false;
  const personaId = listFilterAt(queryKey, 5);
  if (typeof personaId === "string" && session.personaId !== personaId) return false;
  return true;
};

export const patchSessionLists = (
  client: QueryClient,
  tenantId: string,
  sessionId: string,
  session: Session | null,
): void => {
  for (const query of client.getQueryCache().findAll({ queryKey: sessionListsKey(tenantId) })) {
    if (session !== null && !matchesListFilters(query.queryKey, session)) continue;
    const order = listFilterAt(query.queryKey, 7);
    const search = listFilterAt(query.queryKey, 6);
    const patch = (): void => {
      client.setQueryData<InfiniteData<SessionPage>>(query.queryKey, (data) => {
        if (data === undefined) return undefined;
        const present = data.pages.some((page) => page.sessions.some((row) => row.sessionId === sessionId));
        if (session === null && !present) return data;
        if (session !== null && !present && typeof search === "string" && search !== "") return data;
        const insertAtFront = order !== "OldestFirst";
        return {
          ...data,
          pages: data.pages.map((page, index) => ({
            ...page,
            sessions: present
              ? page.sessions.flatMap((row) => {
                  if (row.sessionId !== sessionId) return [row];
                  if (session === null) return [];
                  return [row.updatedAt > session.updatedAt ? row : session];
                })
              : index === (insertAtFront ? 0 : data.pages.length - 1) && session !== null
                ? insertAtFront
                  ? [session, ...page.sessions]
                  : [...page.sessions, session]
                : page.sessions,
          })),
        };
      });
    };
    if (query.state.fetchStatus !== "idle" && query.promise !== undefined) {
      void query.promise.then(patch, patch);
    } else {
      patch();
    }
  }
};
