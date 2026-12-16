import { infiniteQueryOptions, type QueryKey } from "@tanstack/react-query";
import { SESSION_PAGE_SIZE, type Session, type SessionListQuery, type TumpelApi } from "./api/port.ts";

type SessionListState = NonNullable<SessionListQuery["state"]>;

interface SessionPage {
  sessions: Session[];
  after: readonly (string | null)[];
}

type SessionListPageParam = readonly (string | null)[] | undefined;

export const sessionListsKey = (tenantId: string) => [tenantId, "sessionList"] as const;

export const sessionKey = (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId] as const;

export const isSessionList = ({ queryKey }: { queryKey: QueryKey }): boolean => queryKey[1] === "sessionList";

export interface SessionListFilterInput {
  states?: readonly SessionListState[];
  hostId?: string | null;
  triggerId?: string | null;
  personaId?: string | null;
}

export interface SessionListFilters {
  states: readonly SessionListState[];
  hostId: string | null;
  triggerId: string | null;
  personaId: string | null;
}

export const sessionListFilters = (input: SessionListFilterInput): SessionListFilters => ({
  states: [...new Set(input.states ?? [])].sort(),
  hostId: input.hostId ?? null,
  triggerId: input.triggerId ?? null,
  personaId: input.personaId ?? null,
});

export const sessionListOptions = (
  api: Pick<TumpelApi, "listSessions">,
  tenantId: string,
  input: SessionListFilterInput = {},
) => {
  const filters = sessionListFilters(input);
  const states: readonly (SessionListState | null)[] = filters.states.length === 0 ? [null] : filters.states;
  return infiniteQueryOptions({
    queryKey: [...sessionListsKey(tenantId), filters],
    initialPageParam: undefined as SessionListPageParam,
    queryFn: async ({ pageParam }): Promise<SessionPage> => {
      const pages = await Promise.all(
        states.map((state, index) => {
          const cursor = pageParam?.[index];
          if (cursor === null) return Promise.resolve([] as Session[]);
          return api.listSessions({
            ...(state === null ? {} : { state }),
            ...(filters.hostId === null ? {} : { hostId: filters.hostId }),
            ...(filters.triggerId === null ? {} : { triggerId: filters.triggerId }),
            ...(filters.personaId === null ? {} : { personaId: filters.personaId }),
            ...(cursor === undefined ? {} : { after: cursor }),
          });
        }),
      );
      return {
        sessions: pages.flat(),
        after: pages.map((rows) => (rows.length === SESSION_PAGE_SIZE ? (rows.at(-1)?.sessionId ?? null) : null)),
      };
    },
    getNextPageParam: (page, _pages, _param, params) => {
      if (page.after.every((cursor) => cursor === null)) return undefined;
      const repeated = params.some(
        (param) =>
          param !== undefined &&
          param.length === page.after.length &&
          param.every((cursor, index) => cursor === page.after[index]),
      );
      return repeated ? undefined : page.after;
    },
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
};
