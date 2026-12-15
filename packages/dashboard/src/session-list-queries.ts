import {
  focusManager,
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { SESSION_PAGE_SIZE, type Session, type TumpelApi } from "./api/port.ts";

interface SessionPage {
  sessions: Session[];
  after?: string;
}

export const SESSION_CATCH_UP_MS = 1_000;

export type SessionListPager = {
  hasNextPage: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => Promise<unknown>;
};

export const sessionListCatchUpDue = (state: {
  focused: boolean;
  hasNextPage: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
}): boolean => state.focused && state.hasNextPage && !state.isFetching && !state.isFetchNextPageError;

export const useSessionListCatchUp = (list: SessionListPager): void => {
  const focused = useSyncExternalStore(
    focusManager.subscribe,
    () => focusManager.isFocused(),
    () => true,
  );
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = list;
  useEffect(() => {
    if (!sessionListCatchUpDue({ focused, hasNextPage, isFetching, isFetchNextPageError })) return;
    const timer = setTimeout(() => void fetchNextPage(), SESSION_CATCH_UP_MS);
    return () => clearTimeout(timer);
  }, [focused, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);
};

export const sessionListsKey = (tenantId: string) => [tenantId, "sessionList"] as const;

export const sessionKey = (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId] as const;

export const isSessionList = ({ queryKey }: { queryKey: QueryKey }): boolean => queryKey[1] === "sessionList";

export const sessionListOptions = (
  api: Pick<TumpelApi, "listSessions">,
  tenantId: string,
  triggerId: string | null,
  personaId: string | null = null,
) =>
  infiniteQueryOptions({
    queryKey: [...sessionListsKey(tenantId), triggerId, personaId],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<SessionPage> => {
      const sessions = await api.listSessions({
        ...(triggerId === null ? {} : { triggerId }),
        ...(personaId === null ? {} : { personaId }),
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

export const patchSessionLists = (
  client: QueryClient,
  tenantId: string,
  sessionId: string,
  session: Session | null,
): void => {
  for (const query of client.getQueryCache().findAll({ queryKey: sessionListsKey(tenantId) })) {
    const triggerId = query.queryKey[2];
    const personaId = query.queryKey[3];
    if (
      session !== null &&
      typeof triggerId === "string" &&
      (session.startedBy.kind !== "Trigger" || session.startedBy.triggerId !== triggerId)
    ) {
      continue;
    }
    if (session !== null && typeof personaId === "string" && session.personaId !== personaId) continue;
    const patch = (): void => {
      client.setQueryData<InfiniteData<SessionPage>>(query.queryKey, (data) => {
        if (data === undefined) return undefined;
        const present = data.pages.some((page) => page.sessions.some((row) => row.sessionId === sessionId));
        if (session === null && !present) return data;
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
              : index === 0 && session !== null
                ? [session, ...page.sessions]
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
