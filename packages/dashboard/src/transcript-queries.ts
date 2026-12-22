import { type InfiniteData, infiniteQueryOptions, type QueryKey, queryOptions } from "@tanstack/react-query";
import type { TumpelApi, TurnPage } from "./api/port.ts";
import {
  drainTranscript,
  type PlacedSteer,
  placeSteers,
  TRANSCRIPT_PAGE_BYTES,
  type TranscriptView,
} from "./transcript.ts";

export const transcriptKey = (tenantId: string, sessionId: string, turnId: string, compact: boolean) =>
  [tenantId, "sessions", sessionId, "transcript", turnId, compact] as const;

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

export const turnOptions = (api: Pick<TumpelApi, "getTurn">, tenantId: string, turnId: string) =>
  queryOptions({
    queryKey: turnKey(tenantId, turnId),
    queryFn: () => api.getTurn(turnId),
    staleTime: Number.POSITIVE_INFINITY,
  });

export const steersKey = (tenantId: string, turnId: string) => [tenantId, "turns", turnId, "steers"] as const;

export const steersOptions = (
  api: Pick<TumpelApi, "listSteers">,
  tenantId: string,
  sessionId: string,
  turnId: string,
) =>
  queryOptions({
    queryKey: steersKey(tenantId, turnId),
    queryFn: async ({ client, queryKey }): Promise<PlacedSteer[]> => {
      const steers = await api.listSteers(turnId);
      const views = client.getQueriesData<TranscriptView>({
        queryKey: [tenantId, "sessions", sessionId, "transcript", turnId],
      });
      const cursor = Math.max(0, ...views.map(([, view]) => view?.cursor ?? 0));
      return placeSteers(client.getQueryData<PlacedSteer[]>(queryKey), steers, cursor);
    },
  });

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
