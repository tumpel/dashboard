import {
  focusManager,
  type InvalidateQueryFilters,
  type QueryCacheNotifyEvent,
  type QueryClient,
} from "@tanstack/react-query";
import type { EventSubscription, Steer, TranscriptFollowPair, TranscriptFrame } from "./api/port.ts";
import { mergePage, type TranscriptView } from "./transcript.ts";
import { isTranscriptKey, steersKey, transcriptKey } from "./transcript-queries.ts";

const OBSERVER_CHANGES: ReadonlySet<QueryCacheNotifyEvent["type"]> = new Set([
  "observerAdded",
  "observerRemoved",
  "observerOptionsUpdated",
]);

const samePair = (left: TranscriptFollowPair, right: TranscriptFollowPair): boolean =>
  left.sessionId === right.sessionId && left.compact === right.compact;

export const followTranscripts = (
  client: QueryClient,
  tenantId: string,
  setFollows: EventSubscription["setTranscriptFollows"],
  read: (filters: InvalidateQueryFilters) => void,
) => {
  let follows: TranscriptFollowPair[] = [];
  let behind = false;

  const openTranscripts = (): TranscriptFollowPair[] => {
    if (!focusManager.isFocused()) return [];
    const pairs: TranscriptFollowPair[] = [];
    for (const { queryKey } of client.getQueryCache().findAll({ queryKey: [tenantId, "sessions"], type: "active" })) {
      if (!isTranscriptKey(queryKey)) continue;
      const pair = { sessionId: queryKey[2], compact: queryKey[5] };
      if (!pairs.some((known) => samePair(known, pair))) pairs.push(pair);
    }
    return pairs;
  };
  const sync = (): void => {
    const open = openTranscripts();
    if (open.length === follows.length && open.every((pair) => follows.some((known) => samePair(known, pair)))) return;
    follows = open;
    behind = open.length > 0;
    setFollows(open);
  };
  const catchUp = (): void =>
    read({
      queryKey: [tenantId, "sessions"],
      predicate: ({ queryKey, state }) =>
        isTranscriptKey(queryKey) &&
        state.status !== "error" &&
        client.getQueryData<TranscriptView>(queryKey)?.finished !== true,
    });

  const stopCache = client.getQueryCache().subscribe(({ type, query }) => {
    if (OBSERVER_CHANGES.has(type) && isTranscriptKey(query.queryKey)) sync();
  });
  const stopFocus = focusManager.subscribe(sync);
  sync();

  return {
    onFrame: (frame: TranscriptFrame): void => {
      if (frame.event === "TranscriptFollowing") {
        const acknowledged = follows.every((pair) => frame.sessions.some((known) => samePair(known, pair)));
        if (!behind || !acknowledged) return;
        behind = false;
        catchUp();
        return;
      }
      const { sessionId, turnId } = frame;
      const compact = frame.event === "TranscriptStored" || frame.page.form !== "Raw";
      const queryKey = transcriptKey(tenantId, sessionId, turnId, compact);
      const state = client.getQueryState<TranscriptView>(queryKey);
      if (state === undefined || state.status === "error") return;
      const steers = client.getQueryData<Steer[]>(steersKey(tenantId, turnId));
      if (steers?.some(({ state }) => state === "Pending")) {
        read({ queryKey: steersKey(tenantId, turnId), exact: true });
      }
      if (frame.event === "TranscriptStored" || state.data === undefined || frame.after > state.data.cursor) {
        read({ queryKey, exact: true });
        return;
      }
      client.setQueryData(queryKey, mergePage(state.data, frame.page));
    },
    onGap: catchUp,
    onReconnect: (): void => {
      behind = follows.length > 0;
    },
    stop: (): void => {
      stopCache();
      stopFocus();
    },
  };
};
