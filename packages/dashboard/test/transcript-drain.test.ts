import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { environmentManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { TumpelApi } from "../src/api/port.ts";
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
  const isServer = environmentManager.isServer();
  environmentManager.setIsServer(() => false);
  t.after(() => environmentManager.setIsServer(() => isServer));
  t.mock.timers.enable({ apis: ["setInterval"] });
  const observer = new QueryObserver(client, transcriptOptions(api, "tenant-a", "ses_1", "trn_1", true));
  let updates = 0;
  const unsubscribe = observer.subscribe(() => {
    updates += 1;
  });
  t.after(() => {
    unsubscribe();
    client.clear();
  });
  const until = async (settled: () => boolean, description: string): Promise<void> => {
    for (let waited = 0; waited < 1_000; waited += 1) {
      if (settled() && !observer.getCurrentResult().isFetching) return;
      await setImmediate();
    }
    assert.ok(settled() && !observer.getCurrentResult().isFetching, description);
  };
  await until(() => reads.length >= 2, `the initial drain read the backlog: ${JSON.stringify(reads)}`);
  assert.deepEqual(reads, [0, 1]);

  t.mock.timers.tick(2_000);
  await until(() => reads.length >= 3, `the interval poll read again: ${JSON.stringify(reads)}`);
  assert.deepEqual(reads, [0, 1, 1]);

  finished = true;
  t.mock.timers.tick(2_000);
  await until(() => observer.getCurrentResult().data?.finished === true, "the finished page arrived");
  assert.deepEqual(reads, [0, 1, 1, 1]);

  const updatesBefore = updates;
  t.mock.timers.tick(10_000);
  for (let waited = 0; waited < 100; waited += 1) await setImmediate();
  assert.equal(updates, updatesBefore);
  assert.deepEqual(reads, [0, 1, 1, 1]);
});
