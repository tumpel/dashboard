import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { TranscriptPage, TranscriptQuery } from "../src/api/port.ts";
import { drainTranscript, EMPTY_TRANSCRIPT, type TranscriptView } from "../src/transcript.ts";
import { transcriptOptions } from "../src/transcript-queries.ts";

const runningPage = { form: "Compact", sessionId: "ses_1", sessionState: "Running", finished: false } as const;

test("the drain reads a multi-page backlog from the cursor it just received", async () => {
  const client = new QueryClient();
  const queryKey = ["transcript"];
  const requests: number[] = [];
  const result = await client.fetchQuery({
    queryKey,
    queryFn: drainTranscript(async (after) => {
      requests.push(after);
      switch (requests.length) {
        case 1:
          return {
            ...runningPage,
            cursor: 2,
            turns: [{ turnId: "trn_1", lines: [{ lineSeq: 2, text: "second" }] }],
          };
        case 2:
          return {
            ...runningPage,
            cursor: 3,
            turns: [{ turnId: "trn_1", lines: [{ lineSeq: 3, text: "third" }] }],
          };
        case 3:
          assert.equal(client.getQueryData<TranscriptView>(queryKey)?.cursor, 3);
          return { ...runningPage, cursor: 3, turns: [] };
        default:
          assert.fail("the drain read past the end of the backlog");
      }
    }),
  });

  assert.deepEqual(requests, [0, 2, 3]);
  assert.deepEqual(result, {
    ...EMPTY_TRANSCRIPT,
    drained: true,
    cursor: 3,
    lines: [
      { lineSeq: 2, text: "second" },
      { lineSeq: 3, text: "third" },
    ],
  });
});

test("a terminal turn with no lines stops after one read at its baseline", async () => {
  const client = new QueryClient();
  const requests: number[] = [];
  const result = await client.fetchQuery({
    queryKey: ["transcript"],
    queryFn: drainTranscript(async (after) => {
      requests.push(after);
      assert.equal(requests.length, 1);
      return { ...runningPage, sessionState: "Idle", finished: true, cursor: 12, turns: [] };
    }),
  });

  assert.deepEqual(requests, [0]);
  assert.deepEqual(result, { ...EMPTY_TRANSCRIPT, cursor: 12, finished: true, drained: true });
});

test("the last observer leaving aborts the transcript HTTP read", async (t) => {
  const started = Promise.withResolvers<AbortSignal>();
  t.mock.method(globalThis, "fetch", (_request: Request, { signal }: RequestInit) => {
    assert.ok(signal);
    started.resolve(signal);
    return new Promise<Response>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  const api = createHttpApi(
    "https://api.example.com",
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    () => assert.fail("the read raised a notice"),
  );
  const observer = new QueryObserver(new QueryClient(), {
    queryKey: ["transcript"],
    queryFn: drainTranscript((after, signal) => api.readTranscript("ses_1", { turnId: "trn_1", after }, signal)),
    gcTime: 0,
  });
  const unsubscribe = observer.subscribe(() => undefined);
  const signal = await started.promise;
  unsubscribe();

  assert.equal(signal.aborted, true);
});

test("a long turn shows its end first, and the rest joins before it", async () => {
  const client = new QueryClient();
  const firstLine = 1001;
  let stored = 1200;
  const requests: TranscriptQuery[] = [];
  const readTranscript = async (_sessionId: string, query: TranscriptQuery): Promise<TranscriptPage> => {
    requests.push(query);
    const { after = 0, limit = 90 } = query;
    const from = Math.max(after + 1, firstLine);
    const cursor = Math.min(from + limit - 1, stored);
    const lines = Array.from({ length: cursor - from + 1 }, (_, index) => ({
      lineSeq: from + index,
      text: `line ${from + index}`,
    }));
    if (query.compact !== true) {
      const raw = lines.map((line) => ({
        ...line,
        sessionId: "ses_1",
        tenantId: "tenant-a",
        turnId: "trn_1",
        createdAt: 1,
      }));
      return { form: "Raw", sessionState: "Running", lines: raw, cursor, finished: false };
    }
    stored = after === 1090 ? 1201 : stored;
    return { ...runningPage, cursor: Math.max(cursor, after), turns: [{ turnId: "trn_1", lines }] };
  };
  const options = transcriptOptions({ readTranscript }, "tenant-a", "ses_1", "trn_1", true, 200);
  const shown: string[] = [];
  const unsubscribe = client.getQueryCache().subscribe(() => {
    const view = client.getQueryData<TranscriptView>(options.queryKey);
    const lines = view?.lines ?? [];
    const state = view?.beginning === undefined ? `drained ${view?.drained}` : "beginning";
    const now = `${lines[0]?.lineSeq}-${lines.at(-1)?.lineSeq} ${state}`;
    if (view !== undefined && shown.at(-1) !== now) shown.push(now);
  });
  const result = await client.fetchQuery(options);
  unsubscribe();

  assert.deepEqual(
    requests.map(({ after, limit }) => after ?? `first ${limit}`),
    ["first 1", 1160, 0, 1090, 1200, 1201],
  );
  assert.deepEqual(shown, ["1161-1200 beginning", "1001-1200 drained true", "1001-1201 drained true"]);
  assert.deepEqual(
    result.lines.map(({ lineSeq }) => lineSeq),
    Array.from({ length: 201 }, (_, index) => firstLine + index),
  );
});
