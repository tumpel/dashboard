import { queryOptions } from "@tanstack/react-query";
import type { TumpelApi } from "./api/port.ts";
import { drainTranscript, TRANSCRIPT_PAGE_BYTES } from "./transcript.ts";

const POLL_MS = 2_000;

export const transcriptKey = (tenantId: string, sessionId: string, turnId: string, compact: boolean) =>
  [tenantId, "sessions", sessionId, "transcript", turnId, compact] as const;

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
    refetchInterval: (query) => {
      const view = query.state.data;
      return view === undefined || (!view.finished && !view.unrecognised) ? POLL_MS : false;
    },
    gcTime: 0,
  });
