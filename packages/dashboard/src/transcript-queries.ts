import { type QueryKey, queryOptions } from "@tanstack/react-query";
import type { TranscriptQuery, TumpelApi } from "./api/port.ts";
import {
  drainTranscript,
  EMPTY_TRANSCRIPT,
  mergePage,
  TRANSCRIPT_PAGE_BYTES,
  type TranscriptView,
} from "./transcript.ts";

const LONG_TURN_LINES = 80;
const END_LINES = 40;

export const turnTranscriptsKey = (tenantId: string, sessionId: string, turnId: string) =>
  [tenantId, "sessions", sessionId, "transcript", turnId] as const;

export const transcriptKey = (tenantId: string, sessionId: string, turnId: string, compact: boolean) =>
  [...turnTranscriptsKey(tenantId, sessionId, turnId), compact] as const;

export const isTranscriptKey = (queryKey: QueryKey): queryKey is ReturnType<typeof transcriptKey> =>
  queryKey[1] === "sessions" && queryKey[3] === "transcript" && queryKey.length === 6;

export const isTurnTranscriptKey = (queryKey: QueryKey): boolean =>
  queryKey[1] === "sessions" && queryKey[3] === "transcript";

const neverStaleOnceFinished = ({ state }: { state: { data: TranscriptView | undefined } }): "static" | 0 =>
  state.data?.finished === true ? "static" : 0;

type TranscriptApi = Pick<TumpelApi, "readTranscript">;

export const transcriptOptions = (
  api: TranscriptApi,
  tenantId: string,
  sessionId: string,
  turnId: string,
  compact: boolean,
  endFirstOf = 0,
) => {
  const readPage = (after: number, signal: AbortSignal) =>
    api.readTranscript(
      sessionId,
      { turnId, compact: compact ? true : undefined, after, maxBytes: TRANSCRIPT_PAGE_BYTES },
      signal,
    );
  const readEnd = async (signal: AbortSignal): Promise<TranscriptView> => {
    const first = await api.readTranscript(sessionId, { turnId, limit: 1 }, signal);
    if (first.form === "Unrecognised") return EMPTY_TRANSCRIPT;
    const cursor = first.cursor - 1 + endFirstOf - END_LINES;
    return { ...mergePage({ ...EMPTY_TRANSCRIPT, cursor }, await readPage(cursor, signal)), finished: false };
  };
  return queryOptions({
    queryKey: transcriptKey(tenantId, sessionId, turnId, compact),
    queryFn: drainTranscript(readPage, 1, endFirstOf > LONG_TURN_LINES ? readEnd : undefined),
    staleTime: neverStaleOnceFinished,
    gcTime: 0,
  });
};

export const answerOptions = (
  api: TranscriptApi,
  tenantId: string,
  sessionId: string,
  turnId: string,
  answerLineSeq: number,
) =>
  queryOptions({
    queryKey: [...turnTranscriptsKey(tenantId, sessionId, turnId), "answer", answerLineSeq],
    queryFn: drainTranscript(
      (after, signal) =>
        api.readTranscript(sessionId, { turnId, compact: true, after, maxBytes: TRANSCRIPT_PAGE_BYTES }, signal),
      answerLineSeq,
    ),
    staleTime: neverStaleOnceFinished,
    gcTime: 0,
  });

export const fullLineOptions = (
  api: TranscriptApi,
  tenantId: string,
  sessionId: string,
  turnId: string,
  lineSeq: number,
) =>
  queryOptions({
    queryKey: [tenantId, "transcriptLines", sessionId, turnId, lineSeq],
    queryFn: async ({ signal }) => {
      const query: TranscriptQuery = { turnId, compact: true, full: true, after: lineSeq - 1 };
      const page = await api.readTranscript(sessionId, query, signal);
      const turns = page.form === "Compact" ? page.turns : [];
      return {
        parts: turns.flatMap(({ lines }) => lines).flatMap(({ parts = [] }) => parts),
        outcomes: turns.flatMap(({ outcomes = [] }) => outcomes),
      };
    },
    staleTime: "static",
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
