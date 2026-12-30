import { focusManager, type InvalidateQueryFilters, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { LIVE, type LiveStatus, type TenantEvent, type TumpelApi } from "./api/port.ts";
import { notMistralSignIn } from "./mistral-sign-in.ts";
import { sessionListKey } from "./session-list.ts";
import type { TranscriptView } from "./transcript.ts";
import { followTranscripts } from "./transcript-follow.ts";
import { isTranscriptKey, isTranscriptLineKey, isTurnKey, isTurnTranscriptKey } from "./transcript-queries.ts";

const READ_WINDOW_MS = 1_000;
const READ_BUDGET_PER_WINDOW = 2;

export const followLiveQueries = (
  client: QueryClient,
  tenantId: string,
  followEvents: TumpelApi["followEvents"],
  staleQueriesOf: (event: TenantEvent) => InvalidateQueryFilters[],
  gapFilters: InvalidateQueryFilters,
  onStatus: (status: LiveStatus) => void,
): (() => void) => {
  let failed = false;
  let resetWhileHidden = false;
  const pendingResets: QueryKey[] = [];
  const watchedResets = new Set<QueryKey>();
  let watchResets: (() => void) | undefined;
  const readTimes: number[] = [];
  let drainTimer: ReturnType<typeof setTimeout> | undefined;
  let listsPending = false;
  let listRefreshQueued = false;
  const activeListQueries = () =>
    client.getQueryCache().findAll({ queryKey: sessionListKey(tenantId), type: "active" });
  const enqueueResets = (filters: InvalidateQueryFilters): void => {
    if (!focusManager.isFocused()) return;
    for (const query of client.getQueryCache().findAll({ ...filters, type: "active" })) {
      if (!pendingResets.includes(query.queryKey)) pendingResets.push(query.queryKey);
    }
    drainPendingResets();
  };
  const invalidate = async (filters: InvalidateQueryFilters): Promise<void> => {
    await client.invalidateQueries({ ...filters, refetchType: "none" });
    enqueueResets(filters);
  };
  const markLive = (): void => {
    failed = false;
    onStatus(LIVE);
  };
  const ensureResetWatch = (): void => {
    if (watchResets !== undefined) return;
    watchResets = client.getQueryCache().subscribe((event) => {
      if (!watchedResets.has(event.query.queryKey)) return;
      if (event.type === "removed") {
        watchedResets.delete(event.query.queryKey);
        settleListRefresh();
        return;
      }
      if (event.type === "updated" && event.query.state.fetchStatus !== "fetching") {
        watchedResets.delete(event.query.queryKey);
        drainPendingResets();
        settleListRefresh();
      }
    });
  };
  const budgetLeft = (now: number): boolean => {
    while (readTimes.length > 0 && now - (readTimes[0] ?? now) >= READ_WINDOW_MS) readTimes.shift();
    return readTimes.length < READ_BUDGET_PER_WINDOW;
  };
  const spendBudget = (now: number): void => {
    readTimes.push(now);
  };
  const refreshLists = (): void => {
    if (!focusManager.isFocused()) {
      listsPending = true;
      return;
    }
    const now = Date.now();
    if (!budgetLeft(now)) {
      listsPending = true;
      scheduleDrain(now);
      return;
    }
    const fetching = activeListQueries().filter((query) => query.state.fetchStatus === "fetching");
    if (fetching.length > 0) {
      listsPending = false;
      listRefreshQueued = true;
      for (const query of fetching) {
        if (!watchedResets.has(query.queryKey)) {
          watchedResets.add(query.queryKey);
          ensureResetWatch();
        }
      }
      return;
    }
    listsPending = false;
    spendBudget(now);
    void client.invalidateQueries({ queryKey: sessionListKey(tenantId) });
  };
  const settleListRefresh = (): void => {
    if (!listRefreshQueued) return;
    if (activeListQueries().some((query) => query.state.fetchStatus === "fetching")) return;
    listRefreshQueued = false;
    refreshLists();
  };
  const drainPendingResets = (): void => {
    if (!focusManager.isFocused()) return;
    for (let index = 0; index < pendingResets.length; ) {
      const queryKey = pendingResets[index];
      if (queryKey === undefined) return;
      const query = client.getQueryCache().find({ queryKey, exact: true });
      if (query === undefined) {
        pendingResets.splice(index, 1);
        continue;
      }
      if (query.state.fetchStatus === "fetching") {
        if (!watchedResets.has(queryKey)) {
          watchedResets.add(queryKey);
          ensureResetWatch();
        }
        index += 1;
        continue;
      }
      const now = Date.now();
      if (!budgetLeft(now)) {
        scheduleDrain(now);
        return;
      }
      spendBudget(now);
      pendingResets.splice(index, 1);
      void client.refetchQueries({ queryKey, exact: true, type: "active" });
    }
  };
  const drainPending = (): void => {
    if (listsPending) refreshLists();
    drainPendingResets();
    settleListRefresh();
  };
  const scheduleDrain = (now: number): void => {
    if (drainTimer !== undefined) return;
    drainTimer = setTimeout(
      () => {
        drainTimer = undefined;
        drainPending();
      },
      Math.max(0, (readTimes[0] ?? now) + READ_WINDOW_MS - now),
    );
  };
  const isReadToItsEnd = (queryKey: QueryKey): boolean =>
    isTranscriptLineKey(queryKey) ||
    (isTurnTranscriptKey(queryKey) && client.getQueryData<TranscriptView>(queryKey)?.finished === true);
  const recoverQuery = (query: Parameters<typeof notMistralSignIn>[0]): boolean =>
    notMistralSignIn(query) &&
    !isTurnKey(query.queryKey) &&
    query.queryKey[2] !== "list" &&
    !isTranscriptKey(query.queryKey) &&
    !isReadToItsEnd(query.queryKey);
  const runReset = (): void => {
    refreshLists();
    enqueueResets({ type: "active", predicate: recoverQuery });
  };
  const stopFocus = focusManager.subscribe((focused) => {
    if (!focused) return;
    enqueueResets({
      type: "active",
      predicate: (query) => recoverQuery(query) && (failed || query.state.isInvalidated),
    });
    if (resetWhileHidden) {
      resetWhileHidden = false;
      runReset();
    }
    drainPending();
  });
  const subscription = followEvents({
    onEvent: (event) => {
      if ("sessionId" in event && (event.event.startsWith("Session") || event.event.startsWith("Turn"))) {
        refreshLists();
      }
      for (const filter of staleQueriesOf(event)) void invalidate(filter);
    },
    onGap: () => {
      refreshLists();
      transcripts.onGap();
      void invalidate({
        ...gapFilters,
        predicate: (query) => recoverQuery(query) && (gapFilters.predicate?.(query) ?? true),
      });
    },
    onReady: () => {
      markLive();
      if (!focusManager.isFocused()) return;
      enqueueResets({ type: "active", predicate: recoverQuery });
    },
    onReset: () => {
      markLive();
      transcripts.onReconnect();
      if (!focusManager.isFocused()) {
        resetWhileHidden = true;
        return;
      }
      runReset();
    },
    onFailed: (reconnect) => {
      failed = true;
      onStatus({ state: "Stopped", reconnect });
    },
    onLost: () => onStatus({ state: "Reconnecting" }),
    onTranscript: (frame) => transcripts.onFrame(frame),
    onTranscriptReconnect: () => {
      markLive();
      transcripts.onReconnect();
    },
  });
  const transcripts = followTranscripts(client, tenantId, subscription.setTranscriptFollows, enqueueResets);
  return () => {
    transcripts.stop();
    pendingResets.length = 0;
    listRefreshQueued = false;
    watchedResets.clear();
    if (watchResets !== undefined) {
      watchResets();
      watchResets = undefined;
    }
    if (drainTimer !== undefined) clearTimeout(drainTimer);
    stopFocus();
    subscription.stop();
  };
};
