import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import type { TranscriptPage } from "../src/api/port.ts";
import { drainTranscript, EMPTY_TRANSCRIPT, mergeFrame, type TranscriptView } from "../src/transcript.ts";

const runningPage = { form: "Compact", sessionId: "ses_1", sessionState: "Running", finished: false } as const;

test("the drain reads a multi-page backlog while frames move the cache", async () => {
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
          client.setQueryData(queryKey, mergeFrame(EMPTY_TRANSCRIPT, { after: 0, page }).view);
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

test("a read that answers after the last live frame preserves the frame in the cache", async () => {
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
    mergeFrame(view, {
      after: 1,
      page: { ...runningPage, cursor: 2, turns: [{ turnId: "trn_1", lines: [{ lineSeq: 2, text: "second" }] }] },
    }).view,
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
