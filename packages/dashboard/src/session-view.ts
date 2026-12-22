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

export type ListName = "turns" | "snapshots" | "credentialHandovers" | "stopFailures";

interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

const joined = <T>(known: Page<T> | undefined, read: Page<T>, idOf: (item: T) => string): Page<T> | undefined => {
  if (known === undefined || known.items.length === 0 || read.nextCursor === null) return read;
  const readIds = new Set(read.items.map(idOf));
  const reached = known.items.findLastIndex((item) => readIds.has(idOf(item)));
  if (reached === -1) return undefined;
  const earlier = known.items.slice(reached + 1);
  return earlier.length === 0 ? read : { items: [...read.items, ...earlier], nextCursor: known.nextCursor };
};

export const isUnfinished = ({ state }: TurnSummary): boolean => state === "Offered" || state === "Running";

const joinedTurns = async (
  known: () => TurnPage | undefined,
  first: TurnPage,
  readOlder: (after: string) => Promise<TurnPage>,
): Promise<TurnPage> => {
  let read = first;
  while (read.nextCursor !== null) {
    const turns = joined(known(), read, ({ turnId }) => turnId);
    if (turns !== undefined && !turns.items.slice(read.items.length).some(isUnfinished)) return turns;
    const older = await readOlder(read.nextCursor);
    read = { items: [...read.items, ...older.items], nextCursor: older.nextCursor };
  }
  return read;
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
      const known = () => client.getQueryData<SessionView>(queryKey);
      const read = await api.getSessionView(sessionId);
      const turns = await joinedTurns(
        () => known()?.turns,
        read.turns,
        (after) => api.listOlderTurns(sessionId, after),
      );
      const { snapshots, credentialHandovers, stopFailures } = read;
      return {
        ...read,
        turns,
        snapshots: joined(known()?.snapshots, snapshots, ({ snapshotId }) => snapshotId) ?? snapshots,
        credentialHandovers:
          joined(
            known()?.credentialHandovers,
            credentialHandovers,
            ({ credentialHandoverId }) => credentialHandoverId,
          ) ?? credentialHandovers,
        stopFailures: joined(known()?.stopFailures, stopFailures, ({ stopFailureId }) => stopFailureId) ?? stopFailures,
      };
    },
  });
};

export const addOlder = <K extends ListName>(
  client: QueryClient,
  queryKey: ReturnType<typeof sessionViewKey>,
  name: K,
  after: string,
  items: SessionView[K]["items"],
  nextCursor: string | null,
): void =>
  void client.setQueryData<SessionView>(queryKey, (known) =>
    known?.[name].nextCursor === after
      ? { ...known, [name]: { items: [...known[name].items, ...items], nextCursor } }
      : known,
  );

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
