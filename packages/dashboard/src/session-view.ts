import { type InfiniteData, infiniteQueryOptions, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { SessionSummary, SessionView, StartedSession, TumpelApi, Turn, TurnPage } from "./api/port.ts";
import { sessionKey } from "./session-list.ts";
import { turnKey } from "./transcript-queries.ts";

export const sessionViewKey = (tenantId: string, sessionId: string) =>
  [...sessionKey(tenantId, sessionId), "view"] as const;

const keepingEarlierTurns = (known: TurnPage | undefined, read: TurnPage): TurnPage => {
  const oldestRead = read.items.at(-1)?.turnId;
  const earlier = known?.items.slice(known.items.findIndex(({ turnId }) => turnId === oldestRead) + 1) ?? [];
  if (known === undefined || earlier.length === 0 || earlier.length === known.items.length) return read;
  if (earlier.some(({ state }) => state === "Offered" || state === "Running")) return read;
  return { items: [...read.items, ...earlier], nextCursor: known.nextCursor };
};

export const sessionViewOptions = (api: Pick<TumpelApi, "getSessionView">, tenantId: string, sessionId: string) => {
  const queryKey = sessionViewKey(tenantId, sessionId);
  return queryOptions({
    queryKey,
    queryFn: async ({ client }) => {
      const view = await api.getSessionView(sessionId);
      return { ...view, turns: keepingEarlierTurns(client.getQueryData<SessionView>(queryKey)?.turns, view.turns) };
    },
  });
};

export const olderTurnsOptions = (
  api: Pick<TumpelApi, "listOlderTurns">,
  tenantId: string,
  sessionId: string,
  after: string,
) =>
  infiniteQueryOptions({
    queryKey: [...sessionKey(tenantId, sessionId), "olderTurns", after],
    enabled: false,
    gcTime: 0,
    initialPageParam: after,
    queryFn: ({ pageParam }) => api.listOlderTurns(sessionId, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    select: (data: InfiniteData<TurnPage>) => data.pages.flatMap((page) => page.items).reverse(),
  });

const NOTHING_YET = { items: [], nextCursor: null };

export const showStartedSession = (
  client: QueryClient,
  tenantId: string,
  { session, turn }: Pick<StartedSession, "session" | "turn">,
): void => {
  client.setQueryData(turnKey(tenantId, turn.turnId), turn);
  client.setQueryData<SessionView>(sessionViewKey(tenantId, session.sessionId), {
    session,
    turns: { items: [turn], nextCursor: null },
    snapshots: NOTHING_YET,
    credentialHandovers: NOTHING_YET,
    stopFailures: NOTHING_YET,
    triggers: NOTHING_YET,
  });
};

export const showChangedSession = (client: QueryClient, tenantId: string, session: SessionSummary): void =>
  void client.setQueryData<SessionView>(
    sessionViewKey(tenantId, session.sessionId),
    (known) => known && { ...known, session },
  );

export const addSentTurn = (client: QueryClient, tenantId: string, turn: Turn): void => {
  const queryKey = sessionViewKey(tenantId, turn.sessionId);
  client.setQueryData(turnKey(tenantId, turn.turnId), turn);
  client.setQueryData<SessionView>(queryKey, (known) => {
    if (known === undefined || known.turns.items.some(({ turnId }) => turnId === turn.turnId)) return known;
    return { ...known, turns: { ...known.turns, items: [turn, ...known.turns.items] } };
  });
  void client.invalidateQueries({ queryKey, exact: true });
};
