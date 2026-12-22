import { type QueryKey, queryOptions } from "@tanstack/react-query";
import type { TumpelApi } from "./api/port.ts";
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
