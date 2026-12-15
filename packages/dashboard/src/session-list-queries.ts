import { infiniteQueryOptions, type QueryKey } from "@tanstack/react-query";
import { SESSION_PAGE_SIZE, type Session, type TumpelApi } from "./api/port.ts";

interface SessionPage {
  sessions: Session[];
  after?: string;
}

export interface SessionListFilters {
  state: Session["state"] | null;
  hostId: string | null;
  triggerId: string | null;
  personaId: string | null;
  q: string;
}

export const NO_SESSION_FILTERS: SessionListFilters = {
  state: null,
  hostId: null,
  triggerId: null,
  personaId: null,
  q: "",
};

export const sessionListsKey = (tenantId: string) => [tenantId, "sessionList"] as const;

export const sessionKey = (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId] as const;

export const isSessionList = ({ queryKey }: { queryKey: QueryKey }): boolean => queryKey[1] === "sessionList";

export const sessionListOptions = (
  api: Pick<TumpelApi, "listSessions">,
  tenantId: string,
  filters: SessionListFilters = NO_SESSION_FILTERS,
) =>
  infiniteQueryOptions({
    queryKey: [
      ...sessionListsKey(tenantId),
      filters.state,
      filters.hostId,
      filters.triggerId,
      filters.personaId,
      filters.q,
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<SessionPage> => {
      const sessions = await api.listSessions({
        ...(filters.state === null ? {} : { state: filters.state }),
        ...(filters.hostId === null ? {} : { hostId: filters.hostId }),
        ...(filters.triggerId === null ? {} : { triggerId: filters.triggerId }),
        ...(filters.personaId === null ? {} : { personaId: filters.personaId }),
        ...(filters.q === "" ? {} : { title: filters.q }),
        order: "NewestFirst",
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
