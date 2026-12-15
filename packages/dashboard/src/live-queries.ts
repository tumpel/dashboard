import { focusManager, type InvalidateQueryFilters, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { failureOf, type TenantEvent, type TumpelApi } from "./api/port.ts";
import { notMistralSignIn } from "./mistral-sign-in.ts";
import { isSessionList, patchSessionLists, sessionKey, sessionListsKey } from "./session-list-queries.ts";
import { notTranscript, transcriptEvents } from "./transcript-queries.ts";

export interface LiveEventsFailure {
  reconnect?: () => void;
}

const READ_WINDOW_MS = 1_000;
const READ_BUDGET_PER_WINDOW = 2;

export const followLiveQueries = (
  client: QueryClient,
  tenantId: string,
  followEvents: TumpelApi["followEvents"],
  staleQueriesOf: (event: TenantEvent) => InvalidateQueryFilters[],
  gapFilters: InvalidateQueryFilters,
  onFailure: (failure: LiveEventsFailure | null) => void,
  getSession?: TumpelApi["getSession"],
): (() => void) => {
  let failed = false;
  let stopped = false;
  let resetWhileHidden = false;
  const transcripts = transcriptEvents(client, tenantId);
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
  const clearFailure = (): void => {
    if (!failed) return;
    failed = false;
    onFailure(null);
  };
  const pendingSessions = new Set<string>();
  const pendingResets: QueryKey[] = [];
  const watchedResets = new Set<QueryKey>();
  let watchResets: (() => void) | undefined;
  const ensureResetWatch = (): void => {
    if (watchResets !== undefined) return;
    watchResets = client.getQueryCache().subscribe((event) => {
      if (!watchedResets.has(event.query.queryKey)) return;
      if (event.type === "removed") {
        watchedResets.delete(event.query.queryKey);
        return;
      }
      if (event.type === "updated" && event.query.state.fetchStatus !== "fetching") {
        watchedResets.delete(event.query.queryKey);
        drainPendingResets();
      }
    });
  };
  const readingSessions = new Set<string>();
  const readTimes: number[] = [];
  let drainTimer: ReturnType<typeof setTimeout> | undefined;
  let listsPending = false;
  const budgetLeft = (now: number): boolean => {
    while (readTimes.length > 0 && now - (readTimes[0] ?? now) >= READ_WINDOW_MS) readTimes.shift();
    return readTimes.length < READ_BUDGET_PER_WINDOW;
  };
  const spendBudget = (now: number): void => {
    readTimes.push(now);
  };
  const refreshLists = (): void => {
    if (!focusManager.isFocused()) return;
    const lists = client.getQueryCache().findAll({ queryKey: sessionListsKey(tenantId), type: "active" });
    for (const query of lists) {
      const now = Date.now();
      if (!budgetLeft(now)) {
        listsPending = true;
        scheduleDrain(now);
        return;
      }
      spendBudget(now);
      void client.resetQueries({ queryKey: query.queryKey, exact: true });
    }
    listsPending = false;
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
    for (const sessionId of [...pendingSessions]) readSession(sessionId);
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
  const readSession = (sessionId: string): void => {
    if (stopped || getSession === undefined || !focusManager.isFocused() || readingSessions.has(sessionId)) return;
    if (!pendingSessions.delete(sessionId)) return;
    const now = Date.now();
    if (!budgetLeft(now)) {
      pendingSessions.add(sessionId);
      scheduleDrain(now);
      return;
    }
    readingSessions.add(sessionId);
    spendBudget(now);
    void client
      .fetchQuery({ queryKey: sessionKey(tenantId, sessionId), queryFn: () => getSession(sessionId), staleTime: 0 })
      .then(
        (session) => {
          if (!stopped) patchSessionLists(client, tenantId, sessionId, session);
        },
        (error: unknown) => {
          if (stopped) return;
          const failure = failureOf(error);
          if ("status" in failure && failure.status === 404) {
            patchSessionLists(client, tenantId, sessionId, null);
            return;
          }
          onFailure({
            reconnect: () => {
              onFailure(null);
              pendingSessions.add(sessionId);
              readSession(sessionId);
            },
          });
        },
      )
      .finally(() => {
        readingSessions.delete(sessionId);
        readSession(sessionId);
      });
  };
  const resetSessionQueries = (): void => {
    for (const query of client.getQueryCache().findAll({ queryKey: [tenantId, "sessions"], type: "active" })) {
      if (!notTranscript(query)) continue;
      if (!pendingResets.includes(query.queryKey)) pendingResets.push(query.queryKey);
    }
    drainPendingResets();
  };
  const recoverQuery = (query: Parameters<typeof notTranscript>[0]): boolean =>
    notTranscript(query) && notMistralSignIn(query) && !isSessionList(query) && query.queryKey[1] !== "sessions";
  const runReset = (): void => {
    refreshLists();
    enqueueResets({ type: "active", predicate: recoverQuery });
    resetSessionQueries();
    transcripts.drainOpen();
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
    if (failed) transcripts.drainOpen();
  });
  const subscription = followEvents({
    onEvent: (event) => {
      const filters = staleQueriesOf(event);
      if (
        getSession !== undefined &&
        "sessionId" in event &&
        (event.event.startsWith("Session") || event.event.startsWith("Turn")) &&
        client.getQueryCache().find({ queryKey: sessionListsKey(tenantId), exact: false }) !== undefined
      ) {
        const { sessionId } = event;
        pendingSessions.add(sessionId);
        readSession(sessionId);
        for (const filter of filters) {
          void invalidate({ ...filter, predicate: (query) => notTranscript(query) && query.queryKey.length > 3 });
        }
      } else {
        for (const filter of filters) void invalidate(filter);
      }
      transcripts.onEvent(event);
    },
    onGap: () => {
      refreshLists();
      void invalidate({
        ...gapFilters,
        predicate: (query) => recoverQuery(query) && (gapFilters.predicate?.(query) ?? true),
      });
    },
    onReady: () => {
      clearFailure();
      if (!focusManager.isFocused()) return;
      enqueueResets({ type: "active", predicate: recoverQuery });
    },
    onReset: () => {
      clearFailure();
      if (!focusManager.isFocused()) {
        resetWhileHidden = true;
        return;
      }
      runReset();
    },
    onFailed: (reconnect) => {
      failed = true;
      onFailure({ reconnect });
    },
    onTranscript: transcripts.onFrame,
    onTranscriptReconnect: transcripts.drainOpen,
  });
  const stopFollows = transcripts.watch(subscription.setTranscriptFollows, () => failed);
  return () => {
    stopped = true;
    pendingSessions.clear();
    pendingResets.length = 0;
    watchedResets.clear();
    if (watchResets !== undefined) {
      watchResets();
      watchResets = undefined;
    }
    if (drainTimer !== undefined) clearTimeout(drainTimer);
    stopFocus();
    stopFollows();
    subscription.stop();
  };
};
