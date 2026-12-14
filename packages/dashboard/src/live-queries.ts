import { focusManager, type InvalidateQueryFilters, type QueryClient } from "@tanstack/react-query";
import { failureOf, type TenantEvent, type TumpelApi } from "./api/port.ts";
import { notMistralSignIn } from "./mistral-sign-in.ts";
import { isSessionList, patchSessionLists, sessionKey, sessionListsKey } from "./session-list-queries.ts";
import { notTranscript, transcriptEvents } from "./transcript-queries.ts";

export interface LiveEventsFailure {
  reconnect?: () => void;
}

const SESSION_READ_COOLDOWN_MS = 2_000;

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
  let listsNeedRefresh = false;
  let stopped = false;
  const transcripts = transcriptEvents(client, tenantId);
  const invalidate = async (filters: InvalidateQueryFilters): Promise<void> => {
    if (focusManager.isFocused()) await client.cancelQueries(filters);
    await client.invalidateQueries({ ...filters, refetchType: focusManager.isFocused() ? "active" : "none" });
  };
  const clearFailure = (): void => {
    if (!failed) return;
    failed = false;
    onFailure(null);
  };
  const refreshLists = (): void => {
    listsNeedRefresh = !focusManager.isFocused();
    if (!listsNeedRefresh) void client.resetQueries({ queryKey: sessionListsKey(tenantId) });
  };
  const recoverQuery = (query: Parameters<typeof notTranscript>[0]): boolean =>
    notTranscript(query) && notMistralSignIn(query) && !isSessionList(query);
  const pendingSessions = new Set<string>();
  const readingSessions = new Set<string>();
  const lastReadAt = new Map<string, number>();
  let cooldownTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleCooledRead = (): void => {
    if (cooldownTimer !== undefined) return;
    cooldownTimer = setTimeout(() => {
      cooldownTimer = undefined;
      for (const sessionId of [...pendingSessions]) readSession(sessionId);
    }, SESSION_READ_COOLDOWN_MS);
  };
  const readSession = (sessionId: string): void => {
    if (stopped || getSession === undefined || !focusManager.isFocused() || readingSessions.has(sessionId)) return;
    if (!pendingSessions.delete(sessionId)) return;
    if (Date.now() - (lastReadAt.get(sessionId) ?? 0) < SESSION_READ_COOLDOWN_MS) {
      pendingSessions.add(sessionId);
      scheduleCooledRead();
      return;
    }
    readingSessions.add(sessionId);
    lastReadAt.set(sessionId, Date.now());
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
  const stopFocus = focusManager.subscribe((focused) => {
    if (focused) {
      void client.refetchQueries({
        type: "active",
        predicate: (query) => recoverQuery(query) && (failed || query.state.isInvalidated),
      });
      if (failed || listsNeedRefresh) refreshLists();
      for (const sessionId of [...pendingSessions]) readSession(sessionId);
      if (failed) transcripts.drainOpen();
    }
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
      if (failed) refreshLists();
      clearFailure();
      void client.refetchQueries({ type: "active", predicate: recoverQuery });
    },
    onReset: () => {
      clearFailure();
      refreshLists();
      void client.refetchQueries({ predicate: recoverQuery });
      transcripts.drainOpen();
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
    if (cooldownTimer !== undefined) clearTimeout(cooldownTimer);
    stopFocus();
    stopFollows();
    subscription.stop();
  };
};
