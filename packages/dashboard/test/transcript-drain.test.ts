import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { TranscriptPage, TumpelApi } from "../src/api/port.ts";
import { transcriptOptions } from "../src/queries.ts";
import { drainTranscript, EMPTY_TRANSCRIPT, mergePage, type TranscriptView } from "../src/transcript.ts";

const runningPage = { form: "Compact", sessionId: "ses_1", sessionState: "Running", finished: false } as const;

test("the drain reads a multi-page backlog while the cache advances", async () => {
  const client = new QueryClient();
  const queryKey = ["transcript"];
  const requests: number[] = [];
  const result = await client.fetchQuery({
    queryKey,
    queryFn: drainTranscript(async (after) => {
      requests.push(after);
      switch (requests.length) {
        case 1: {
          const page = {
            ...runningPage,
            cursor: 2,
            turns: [{ turnId: "trn_1", lines: [{ lineSeq: 2, text: "second" }] }],
          };
          client.setQueryData(queryKey, mergePage(EMPTY_TRANSCRIPT, page));
          return page;
        }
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
    cursor: 3,
    lines: [
      { lineSeq: 2, text: "second" },
      { lineSeq: 3, text: "third" },
    ],
  });
});

test("a read that answers after the cache advanced preserves the newer cache", async () => {
  const client = new QueryClient();
  const queryKey = ["transcript"];
  const view = { ...EMPTY_TRANSCRIPT, cursor: 1, lines: [{ lineSeq: 1, text: "first" }] };
  client.setQueryData(queryKey, view);
  const request = Promise.withResolvers<number>();
  const response = Promise.withResolvers<TranscriptPage>();
  const requests: number[] = [];
  const drain = client.fetchQuery({
    queryKey,
    queryFn: drainTranscript((after) => {
      requests.push(after);
      assert.equal(requests.length, 1);
      request.resolve(after);
      return response.promise;
    }),
  });
  assert.equal(await request.promise, 1);
  client.setQueryData(
    queryKey,
    mergePage(view, {
      ...runningPage,
      cursor: 2,
      turns: [{ turnId: "trn_1", lines: [{ lineSeq: 2, text: "second" }] }],
    }),
  );
  response.resolve({ ...runningPage, cursor: 1, turns: [] });

  const result = await drain;
  assert.deepEqual(result, {
    ...view,
    cursor: 2,
    lines: [...view.lines, { lineSeq: 2, text: "second" }],
  });
  assert.deepEqual(client.getQueryData(queryKey), result);
  assert.deepEqual(requests, [1]);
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
  assert.deepEqual(result, { ...EMPTY_TRANSCRIPT, cursor: 12, finished: true });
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

test("an unfinished transcript polls on the interval and stops once finished", async (t) => {
  const client = new QueryClient();
  const reads: number[] = [];
  let finished = false;
  const api: Pick<TumpelApi, "readTranscript"> = {
    readTranscript: async (_sessionId, query) => {
      const after = query.after ?? 0;
      reads.push(after);
      return {
        ...runningPage,
        cursor: Math.max(after, 1),
        turns: [{ turnId: "trn_1", lines: after === 0 ? [{ lineSeq: 1, text: "first" }] : [] }],
        finished,
      };
    },
  };
  t.mock.timers.enable({ apis: ["setInterval"] });
  const observer = new QueryObserver(client, transcriptOptions(api, "tenant-a", "ses_1", "trn_1", true));
  const unsubscribe = observer.subscribe(() => undefined);
  t.after(() => {
    unsubscribe();
    client.clear();
  });
  const untilReads = async (count: number): Promise<void> => {
    while (reads.length < count) await setImmediate();
  };
  await untilReads(2);
  assert.deepEqual(reads, [0, 1]);

  t.mock.timers.tick(2_000);
  await untilReads(3);
  assert.deepEqual(reads, [0, 1, 1]);

  finished = true;
  t.mock.timers.tick(2_000);
  await untilReads(4);
  assert.deepEqual(reads, [0, 1, 1, 1]);
  assert.equal(observer.getCurrentResult().data?.finished, true);

  t.mock.timers.tick(10_000);
  await setImmediate();
  assert.deepEqual(reads, [0, 1, 1, 1]);
});
