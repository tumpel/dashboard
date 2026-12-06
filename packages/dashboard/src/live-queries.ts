import { focusManager, type InvalidateQueryFilters, type QueryClient } from "@tanstack/react-query";
import type { TenantEvent, TumpelApi } from "./api/port.ts";
import { isTranscriptQuery, transcriptEvents } from "./transcript-queries.ts";

export interface LiveEventsFailure {
  reconnect?: () => void;
}

export const followLiveQueries = (
  client: QueryClient,
  tenantId: string,
  followEvents: TumpelApi["followEvents"],
  staleQueriesOf: (event: TenantEvent) => InvalidateQueryFilters[],
  gapFilters: InvalidateQueryFilters,
  onFailure: (failure: LiveEventsFailure | null) => void,
): (() => void) => {
  let failed = false;
  const transcripts = transcriptEvents(client, tenantId);
  const otherQueries = (query: Parameters<typeof isTranscriptQuery>[0]): boolean => !isTranscriptQuery(query);
  const invalidate = async (filters: InvalidateQueryFilters): Promise<void> => {
    if (focusManager.isFocused()) await client.cancelQueries(filters);
    await client.invalidateQueries({ ...filters, refetchType: focusManager.isFocused() ? "active" : "none" });
  };
  const clearFailure = (): void => {
    if (!failed) return;
    failed = false;
    onFailure(null);
  };
  const stopFocus = focusManager.subscribe((focused) => {
    if (focused) {
      void client.refetchQueries({
        type: "active",
        predicate: (query) => otherQueries(query) && (failed || query.state.isInvalidated),
      });
      if (failed) transcripts.drainOpen();
    }
  });
  const subscription = followEvents({
    onEvent: (event) => {
      for (const filters of staleQueriesOf(event)) void invalidate(filters);
      transcripts.onEvent(event);
    },
    onGap: () => void invalidate(gapFilters),
    onReady: () => {
      clearFailure();
      void client.refetchQueries({ type: "active", predicate: otherQueries });
    },
    onRestore: () => {
      void client.refetchQueries({ type: "active", predicate: otherQueries });
      transcripts.drainOpen();
    },
    onReset: () => {
      clearFailure();
      void client.refetchQueries({ predicate: otherQueries });
      transcripts.drainOpen();
    },
    onFailed: (reconnect) => {
      failed = true;
      onFailure({ reconnect });
    },
    onTranscript: transcripts.onFrame,
    onTranscriptReconnect: transcripts.drainOpen,
  });
  const stopFollows = transcripts.watch(subscription.setTranscriptFollows);
  return () => {
    stopFocus();
    stopFollows();
    subscription.stop();
  };
};
