import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type {
  SessionSummary,
  SessionView,
  StartedSession,
  TumpelApi,
  Turn,
  TurnPage,
  TurnSummary,
} from "./api/port.ts";
import { sessionKey } from "./session-list.ts";
import { turnKey } from "./transcript-queries.ts";

export const sessionViewKey = (tenantId: string, sessionId: string) =>
  [...sessionKey(tenantId, sessionId), "view"] as const;

export const turnsSinceKey = (tenantId: string, sessionId: string) =>
  [...sessionKey(tenantId, sessionId), "turnsSince"] as const;

export const readTurnsSince = async (
  api: Pick<TumpelApi, "listOlderTurns">,
  sessionId: string,
  since: number,
): Promise<TurnSummary[]> => {
  let page = await api.listOlderTurns(sessionId);
  const turns = [...page.items];
  while (page.nextCursor !== null && turns.every(({ createdAt }) => createdAt > since)) {
    page = await api.listOlderTurns(sessionId, page.nextCursor);
    turns.push(...page.items);
  }
  return turns.filter(({ updatedAt }) => updatedAt > since);
};

export const isUnfinished = ({ state }: TurnSummary): boolean =>
  state === "Offered" || state === "Running" || state === "Unknown";

export const mayNeverHaveRun = (turn: TurnSummary): boolean =>
  turn.state === "Offered" || (turn.state === "Failed" && turn.reason === "Cancelled" && turn.lineCount === 0);

const olderHaveEnded = (turn: TurnSummary): boolean => turn.state !== "Unknown" && !mayNeverHaveRun(turn);

const joined = (known: TurnPage | undefined, read: TurnPage): TurnPage | undefined => {
  if (known === undefined || known.items.length === 0) return read.items.some(olderHaveEnded) ? read : undefined;
  const readIds = new Set(read.items.map(({ turnId }) => turnId));
  const reached = known.items.findLastIndex(({ turnId }) => readIds.has(turnId));
  const earlier = known.items.slice(reached + 1);
  if (reached === -1 || earlier.some(isUnfinished)) return undefined;
  return earlier.length === 0 ? read : { items: [...read.items, ...earlier], nextCursor: known.nextCursor };
};

export const sessionViewOptions = (
  api: Pick<TumpelApi, "getSessionView" | "listOlderTurns">,
  tenantId: string,
  sessionId: string,
) => {
  const queryKey = sessionViewKey(tenantId, sessionId);
  return queryOptions({
    queryKey,
    queryFn: async ({ client }): Promise<SessionView> => {
      const view = await api.getSessionView(sessionId);
      let read = view.turns;
      while (read.nextCursor !== null) {
        const turns = joined(client.getQueryData<SessionView>(queryKey)?.turns, read);
        if (turns !== undefined) return { ...view, turns };
        const older = await api.listOlderTurns(sessionId, read.nextCursor);
        read = { items: [...read.items, ...older.items], nextCursor: older.nextCursor };
      }
      return { ...view, turns: read };
    },
  });
};

export const addOlderTurns = (
  client: QueryClient,
  tenantId: string,
  sessionId: string,
  after: string,
  older: TurnPage,
): readonly TurnSummary[] => {
  const query = client.getQueryCache().find<SessionView>({ queryKey: sessionViewKey(tenantId, sessionId) });
  const view = query?.state.data;
  if (query === undefined || view === undefined) return [];
  const held = new Set(view.turns.items.map(({ turnId }) => turnId));
  const added = older.items.filter(({ turnId }) => !held.has(turnId));
  if (added.length === 0 && view.turns.nextCursor !== after) return view.turns.items;
  const items = [...view.turns.items, ...added];
  query.setState({ data: { ...view, turns: { items, nextCursor: older.nextCursor } } });
  return items;
};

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

export const showTurn = (client: QueryClient, tenantId: string, turn: Turn): Promise<void> => {
  client.setQueryData(turnKey(tenantId, turn.turnId), turn);
  void client.invalidateQueries({ queryKey: turnsSinceKey(tenantId, turn.sessionId) });
  return client.invalidateQueries({ queryKey: sessionViewKey(tenantId, turn.sessionId), exact: true });
};
