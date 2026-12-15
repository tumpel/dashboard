import { type QueryClient, type QueryKey, queryOptions } from "@tanstack/react-query";
import { SESSION_PAGE_SIZE, type Session, type TumpelApi } from "./api/port.ts";

export const sessionListsKey = (tenantId: string) => [tenantId, "sessionList"] as const;

export const sessionKey = (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId] as const;

export const isSessionList = ({ queryKey }: { queryKey: QueryKey }): boolean => queryKey[1] === "sessionList";

const byNewestFirst = (a: Session, b: Session): number => b.updatedAt - a.updatedAt;

export const sessionListOptions = (
  api: Pick<TumpelApi, "listSessions">,
  tenantId: string,
  triggerId: string | null,
  personaId: string | null = null,
) =>
  queryOptions({
    queryKey: [...sessionListsKey(tenantId), triggerId, personaId],
    queryFn: async (): Promise<Session[]> => {
      const sessions = new Map<string, Session>();
      const cursors = new Set<string>();
      let after: string | undefined;
      for (;;) {
        const page = await api.listSessions({
          ...(triggerId === null ? {} : { triggerId }),
          ...(personaId === null ? {} : { personaId }),
          ...(after === undefined ? {} : { after }),
        });
        for (const session of page) {
          const previous = sessions.get(session.sessionId);
          if (previous === undefined || previous.updatedAt < session.updatedAt)
            sessions.set(session.sessionId, session);
        }
        if (page.length < SESSION_PAGE_SIZE) break;
        const next = page.at(-1)?.sessionId;
        if (next === undefined || cursors.has(next)) break;
        cursors.add(next);
        after = next;
      }
      return [...sessions.values()].sort(byNewestFirst);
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
      client.setQueryData<Session[]>(query.queryKey, (data) => {
        if (data === undefined) return undefined;
        if (session === null) return data.filter((row) => row.sessionId !== sessionId);
        const present = data.some((row) => row.sessionId === sessionId);
        const next = present
          ? data.map((row) => (row.sessionId === sessionId && row.updatedAt <= session.updatedAt ? session : row))
          : [session, ...data];
        return next.sort(byNewestFirst);
      });
    };
    if (query.state.fetchStatus !== "idle" && query.promise !== undefined) {
      void query.promise.then(patch, patch);
    } else {
      patch();
    }
  }
};
