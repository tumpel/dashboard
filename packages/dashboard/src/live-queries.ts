import { focusManager, type InvalidateQueryFilters, type QueryClient } from "@tanstack/react-query";
import type { TenantEvent, TumpelApi } from "./api/port.ts";

export interface LiveEventsFailure {
  reconnect?: () => void;
}

export const followLiveQueries = (
  client: QueryClient,
  followEvents: TumpelApi["followEvents"],
  staleQueriesOf: (event: TenantEvent) => InvalidateQueryFilters[],
  gapFilters: InvalidateQueryFilters,
  onFailure: (failure: LiveEventsFailure | null) => void,
): (() => void) => {
  let failed = false;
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
      void client.refetchQueries({ type: "active", predicate: (query) => failed || query.state.isInvalidated });
    }
  });
  const stopEvents = followEvents({
    onEvent: (event) => {
      for (const filters of staleQueriesOf(event)) void invalidate(filters);
    },
    onGap: () => void invalidate(gapFilters),
    onReady: () => {
      clearFailure();
      void client.refetchQueries({ type: "active" });
    },
    onRestore: () => void client.refetchQueries({ type: "active" }),
    onReset: () => {
      clearFailure();
      void client.refetchQueries();
    },
    onFailed: (reconnect) => {
      failed = true;
      onFailure({ reconnect });
    },
  });
  return () => {
    stopFocus();
    stopEvents();
  };
};
