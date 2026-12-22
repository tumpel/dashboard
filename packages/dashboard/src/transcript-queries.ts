import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  type QueryKey,
  queryOptions,
} from "@tanstack/react-query";
import type { Session, TumpelApi, Turn, TurnPage } from "./api/port.ts";
import { drainTranscript, TRANSCRIPT_PAGE_BYTES } from "./transcript.ts";

export const turnTranscriptsKey = (tenantId: string, sessionId: string, turnId: string) =>
  [tenantId, "sessions", sessionId, "transcript", turnId] as const;

export const transcriptKey = (tenantId: string, sessionId: string, turnId: string, compact: boolean) =>
  [...turnTranscriptsKey(tenantId, sessionId, turnId), compact] as const;

export const isTranscriptKey = (queryKey: QueryKey): queryKey is ReturnType<typeof transcriptKey> =>
  queryKey[1] === "sessions" && queryKey[3] === "transcript" && queryKey.length === 6;

export const transcriptOptions = (
  api: Pick<TumpelApi, "readTranscript">,
  tenantId: string,
  sessionId: string,
  turnId: string,
  compact: boolean,
) =>
  queryOptions({
    queryKey: transcriptKey(tenantId, sessionId, turnId, compact),
    queryFn: drainTranscript((after, signal) =>
      api.readTranscript(
        sessionId,
        { turnId, compact: compact ? true : undefined, after, maxBytes: TRANSCRIPT_PAGE_BYTES },
        signal,
      ),
    ),
    gcTime: 0,
  });

export const turnKey = (tenantId: string, turnId: string) => [tenantId, "turns", turnId] as const;

export const isTurnKey = (queryKey: QueryKey): boolean => queryKey[1] === "turns" && queryKey.length === 3;

export const turnOptions = (api: Pick<TumpelApi, "getTurn">, tenantId: string, turnId: string) =>
  queryOptions({
    queryKey: turnKey(tenantId, turnId),
    queryFn: () => api.getTurn(turnId),
    staleTime: Number.POSITIVE_INFINITY,
  });

export const steersKey = (tenantId: string, turnId: string) => [tenantId, "turns", turnId, "steers"] as const;

export const steersOptions = (api: Pick<TumpelApi, "listSteers">, tenantId: string, turnId: string) =>
  queryOptions({ queryKey: steersKey(tenantId, turnId), queryFn: () => api.listSteers(turnId) });

export const newestTurnsKey = (tenantId: string, sessionId: string) =>
  [tenantId, "sessions", sessionId, "newestTurns"] as const;

export const newestTurnsOptions = (api: Pick<TumpelApi, "listNewestTurns">, tenantId: string, sessionId: string) =>
  infiniteQueryOptions({
    queryKey: newestTurnsKey(tenantId, sessionId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.listNewestTurns(sessionId, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    select: (data: InfiniteData<TurnPage>) => data.pages.flatMap((page) => page.items).reverse(),
  });

const refreshNewestTurns = (client: QueryClient, tenantId: string, sessionId: string): void =>
  void client.invalidateQueries(
    { queryKey: newestTurnsKey(tenantId, sessionId), exact: true },
    { cancelRefetch: false },
  );

export const refreshTurnsMissing = (
  client: QueryClient,
  tenantId: string,
  { sessionId, lastTurnId }: Pick<Session, "sessionId" | "lastTurnId">,
): void => {
  const listed = client.getQueryData<InfiniteData<TurnPage>>(newestTurnsKey(tenantId, sessionId));
  if (listed === undefined || listed.pages.some(({ items }) => items.some(({ turnId }) => turnId === lastTurnId)))
    return;
  refreshNewestTurns(client, tenantId, sessionId);
};

export const addSentTurn = (client: QueryClient, tenantId: string, turn: Turn): void => {
  client.setQueryData(turnKey(tenantId, turn.turnId), turn);
  client.setQueryData<InfiniteData<TurnPage>>(newestTurnsKey(tenantId, turn.sessionId), (known) => {
    const [first, ...rest] = known?.pages ?? [];
    if (known === undefined || first === undefined) return known;
    if (first.items.some(({ turnId }) => turnId === turn.turnId)) return known;
    return { ...known, pages: [{ ...first, items: [turn, ...first.items] }, ...rest] };
  });
  refreshNewestTurns(client, tenantId, turn.sessionId);
};
