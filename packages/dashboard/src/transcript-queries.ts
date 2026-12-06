import { type Query, type QueryClient, type QueryKey, queryOptions } from "@tanstack/react-query";
import type { TenantEvent, TranscriptFollowPair, TranscriptFrame, TumpelApi } from "./api/port.ts";
import {
  drainTranscript,
  EMPTY_TRANSCRIPT,
  mergeFrame,
  TRANSCRIPT_PAGE_BYTES,
  type TranscriptView,
} from "./transcript.ts";

export const transcriptKey = (tenantId: string, sessionId: string, turnId: string, compact: boolean) =>
  [tenantId, "sessions", sessionId, "transcript", turnId, compact] as const;

export const notTranscript = ({ queryKey }: { queryKey: QueryKey }): boolean => queryKey[3] !== "transcript";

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
    initialData: EMPTY_TRANSCRIPT,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });

const queued = new WeakSet<Query>();

export const requestTranscriptDrain = (client: QueryClient, query: Query): void => {
  if (!query.isActive() || queued.has(query)) return;
  if (query.state.fetchStatus === "idle") {
    void client.refetchQueries({ queryKey: query.queryKey, exact: true, type: "active" }, { cancelRefetch: false });
    return;
  }
  queued.add(query);
  const rerun = (): void => {
    queued.delete(query);
    requestTranscriptDrain(client, query);
  };
  void query.fetch().then(rerun, rerun);
};

export const transcriptEvents = (client: QueryClient, tenantId: string) => {
  const cache = client.getQueryCache();
  const openViews = () =>
    cache
      .findAll({ queryKey: [tenantId, "sessions"], type: "active", predicate: (query) => !notTranscript(query) })
      .flatMap((query) => {
        const { queryKey } = query;
        const sessionId = queryKey[2];
        const turnId = queryKey[4];
        const compact = queryKey[5];
        return typeof sessionId === "string" && typeof turnId === "string" && typeof compact === "boolean"
          ? [{ query, sessionId, turnId, compact }]
          : [];
      });

  const drain = (query: Query): void => requestTranscriptDrain(client, query);
  const drainOpen = (): void => {
    for (const { query } of openViews()) drain(query);
  };

  return {
    watch: (send: (pairs: TranscriptFollowPair[]) => void, isFailed: () => boolean): (() => void) => {
      const sendOpen = (): void => {
        const pairs = new Map<string, TranscriptFollowPair>();
        for (const { sessionId, compact } of openViews()) {
          pairs.set(JSON.stringify([sessionId, compact]), { sessionId, compact });
        }
        send([...pairs.values()]);
      };
      sendOpen();
      if (isFailed()) drainOpen();
      return cache.subscribe(({ type, query }) => {
        if (type !== "observerAdded" && type !== "observerRemoved") return;
        if (query.queryKey[0] !== tenantId || notTranscript(query)) return;
        sendOpen();
        if (type === "observerAdded" && isFailed() && query.getObserversCount() === 1) drain(query);
      });
    },
    onFrame: (frame: TranscriptFrame): void => {
      for (const { query, sessionId, turnId, compact } of openViews()) {
        if (frame.event === "TranscriptFollowing") {
          if (frame.sessions.some((pair) => pair.sessionId === sessionId && pair.compact === compact)) drain(query);
          continue;
        }
        if (frame.sessionId !== sessionId || frame.turnId !== turnId) continue;
        if (frame.event === "TranscriptStored") {
          if (compact) drain(query);
          continue;
        }
        if (frame.page.form !== "Unrecognised" && frame.page.form !== (compact ? "Compact" : "Raw")) continue;
        const view = client.getQueryData<TranscriptView>(query.queryKey) ?? EMPTY_TRANSCRIPT;
        const merged = mergeFrame(view, frame);
        if (merged.gap) drain(query);
        else client.setQueryData(query.queryKey, merged.view);
      }
    },
    onEvent: (event: TenantEvent): void => {
      if (event.event !== "TurnCompleted" && event.event !== "TurnFailed") return;
      for (const { query, sessionId, turnId } of openViews()) {
        if (event.sessionId === sessionId && event.turnId === turnId) drain(query);
      }
    },
    drainOpen,
  };
};
