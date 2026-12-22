import assert from "node:assert/strict";
import { test } from "node:test";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import type { EventListener, TranscriptFollowPair, TranscriptPage, TranscriptQuery } from "../src/api/port.ts";
import { followLiveQueries } from "../src/live-queries.ts";
import type { TranscriptView } from "../src/transcript.ts";
import { transcriptKey, transcriptOptions } from "../src/transcript-queries.ts";

const page = (cursor: number, lineSeqs: number[]): TranscriptPage => ({
  form: "Compact",
  sessionId: "ses_1",
  sessionState: "Running",
  turns: [{ turnId: "trn_1", lines: lineSeqs.map((lineSeq) => ({ lineSeq, text: `line ${lineSeq}` })) }],
  cursor,
  finished: false,
});

const appended = (after: number, cursor: number, lineSeqs: number[]) =>
  ({
    event: "TranscriptAppended",
    tenantId: "tenant-a",
    sessionId: "ses_1",
    turnId: "trn_1",
    after,
    page: page(cursor, lineSeqs),
  }) as const;

test("an open transcript follows the socket, reads only to close a gap, and stops when hidden", async (t) => {
  const client = new QueryClient();
  let stored = 2;
  const reads: number[] = [];
  const readTranscript = async (_sessionId: string, { after = 0 }: TranscriptQuery): Promise<TranscriptPage> => {
    reads.push(after);
    const missing = Array.from({ length: stored - after }, (_, index) => after + index + 1);
    return page(stored, missing);
  };
  const follows: TranscriptFollowPair[][] = [];
  let events: EventListener | undefined;
  const stop = followLiveQueries(
    client,
    "tenant-a",
    (listener) => {
      events = listener;
      return { setTranscriptFollows: (sessions) => follows.push(sessions), stop: () => undefined };
    },
    () => [],
    { queryKey: ["tenant-a"] },
    () => undefined,
  );
  const observer = new QueryObserver(client, transcriptOptions({ readTranscript }, "tenant-a", "ses_1", "trn_1", true));
  const unsubscribe = observer.subscribe(() => undefined);
  t.after(() => {
    unsubscribe();
    stop();
    focusManager.setFocused(undefined);
    client.clear();
  });
  const pair = { sessionId: "ses_1", compact: true };
  const shown = () => client.getQueryData<TranscriptView>(transcriptKey("tenant-a", "ses_1", "trn_1", true));
  const until = async (cursor: number): Promise<void> => {
    while (shown()?.cursor !== cursor || observer.getCurrentResult().isFetching) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };

  await until(2);
  assert.deepEqual(follows, [[pair]]);
  assert.deepEqual(reads, [0, 2]);

  events?.onTranscript(appended(2, 3, [3]));
  assert.equal(shown()?.cursor, 3);
  assert.deepEqual(reads, [0, 2]);

  stored = 5;
  events?.onTranscript({ event: "TranscriptFollowing", sessions: [pair] });
  await until(5);
  assert.deepEqual(reads, [0, 2, 3, 5]);

  stored = 7;
  events?.onTranscript(appended(6, 7, [7]));
  await until(7);
  assert.deepEqual(
    shown()?.lines.map(({ lineSeq }) => lineSeq),
    [1, 2, 3, 4, 5, 6, 7],
  );

  stored = 8;
  events?.onGap();
  await until(8);

  focusManager.setFocused(false);
  assert.deepEqual(follows.at(-1), []);
  focusManager.setFocused(true);
  assert.deepEqual(follows.at(-1), [pair]);
});

test("a queued turn's transcript is followed once the turn starts", (t) => {
  const client = new QueryClient();
  const follows: TranscriptFollowPair[][] = [];
  const stop = followLiveQueries(
    client,
    "tenant-a",
    () => ({ setTranscriptFollows: (sessions) => follows.push(sessions), stop: () => undefined }),
    () => [],
    { queryKey: ["tenant-a"] },
    () => undefined,
  );
  const options = transcriptOptions({ readTranscript: async () => page(0, []) }, "tenant-a", "ses_1", "trn_1", true);
  const observer = new QueryObserver(client, { ...options, enabled: false });
  const unsubscribe = observer.subscribe(() => undefined);
  t.after(() => {
    unsubscribe();
    stop();
    client.clear();
  });
  assert.deepEqual(follows, []);

  observer.setOptions(options);
  assert.deepEqual(follows, [[{ sessionId: "ses_1", compact: true }]]);
});
