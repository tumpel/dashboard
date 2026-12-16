import { type InfiniteData, infiniteQueryOptions, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { SESSION_PAGE_SIZE, type Session, type SessionListQuery, type TumpelApi } from "./api/port.ts";
import { sessionHostId } from "./fleet.ts";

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

export const matchesSessionListFilters = (session: Session, filters: SessionListFilters): boolean =>
  (filters.states.length === 0 || filters.states.some((state) => state === session.state)) &&
  (filters.hostId === null || sessionHostId(session) === filters.hostId) &&
  (filters.triggerId === null ||
    (session.startedBy.kind === "Trigger" && session.startedBy.triggerId === filters.triggerId)) &&
  (filters.personaId === null || session.personaId === filters.personaId);

const LIST_READ_WINDOW_MS = 1_000;
const LIST_READ_BUDGET_PER_WINDOW = 2;

const listReadTimesByClient = new WeakMap<QueryClient, number[]>();

const paceListRead = async (client: QueryClient): Promise<void> => {
  const readTimes = listReadTimesByClient.get(client) ?? [];
  listReadTimesByClient.set(client, readTimes);
  for (;;) {
    const now = Date.now();
    while (readTimes.length > 0 && now - (readTimes[0] ?? now) >= LIST_READ_WINDOW_MS) readTimes.shift();
    if (readTimes.length < LIST_READ_BUDGET_PER_WINDOW) {
      readTimes.push(now);
      return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, LIST_READ_WINDOW_MS - (now - (readTimes[0] ?? now))));
  }
};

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
    queryFn: async ({ pageParam, client }): Promise<SessionPage> => {
      const pages: Session[][] = [];
      for (const [index, state] of states.entries()) {
        const cursor = pageParam?.[index];
        if (cursor === null) {
          pages.push([]);
          continue;
        }
        await paceListRead(client);
        pages.push(
          await api.listSessions({
            ...(state === null ? {} : { state }),
            ...(filters.hostId === null ? {} : { hostId: filters.hostId }),
            ...(filters.triggerId === null ? {} : { triggerId: filters.triggerId }),
            ...(filters.personaId === null ? {} : { personaId: filters.personaId }),
            ...(cursor === undefined ? {} : { after: cursor }),
          }),
        );
      }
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

const isSessionListFilters = (value: unknown): value is SessionListFilters => {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.states) &&
    (candidate.hostId === null || typeof candidate.hostId === "string") &&
    (candidate.triggerId === null || typeof candidate.triggerId === "string") &&
    (candidate.personaId === null || typeof candidate.personaId === "string")
  );
};

export const patchSessionLists = (
  client: QueryClient,
  tenantId: string,
  sessionId: string,
  session: Session | null,
): void => {
  for (const query of client.getQueryCache().findAll({ queryKey: sessionListsKey(tenantId) })) {
    const filters = query.queryKey[2];
    if (!isSessionListFilters(filters)) continue;
    const keep = session !== null && matchesSessionListFilters(session, filters);
    const patch = (): void => {
      client.setQueryData<InfiniteData<SessionPage>>(query.queryKey, (data) => {
        if (data === undefined) return undefined;
        const present = data.pages.some((page) => page.sessions.some((row) => row.sessionId === sessionId));
        if (!keep && !present) return data;
        return {
          ...data,
          pages: data.pages.map((page, index) => ({
            ...page,
            sessions: present
              ? page.sessions.flatMap((row) => {
                  if (row.sessionId !== sessionId) return [row];
                  if (session !== null && row.updatedAt > session.updatedAt) return [row];
                  if (!keep || session === null) return [];
                  return [session];
                })
              : index === 0 && keep && session !== null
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
