import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiFailure, type EventPage } from "../src/api/port.ts";
import { readStepNotices, STEP_NOTICE_WINDOW } from "../src/step-notices.ts";

const notice = (eventId: number) => ({
  event: "SessionStepScheduled" as const,
  eventId,
  tenantId: "tnt_a",
  createdAt: eventId,
  sessionId: "ses_a",
  step: "Suspend" as const,
  dueAt: "2026-12-20T10:00:00Z",
});

const page = (events: ReturnType<typeof notice>[], lastEventId: number): EventPage => ({ events, lastEventId });

test("a pruned log starts at the oldest retained event and a retained notice still shows", async () => {
  const asked: number[] = [];
  const feed = await readStepNotices(
    async (query) => {
      asked.push(query.afterEventId ?? 0);
      if (query.afterEventId === 0) {
        throw new ApiFailure({
          kind: "Problem",
          status: 410,
          problem: {
            code: "EventCursorExpired",
            title: "Cursor expired",
            detail: "The log starts later.",
            fix: "Read from the oldest event.",
            oldestEventId: 50,
          },
        });
      }
      return query.afterEventId === 49 ? page([notice(60)], 60) : page([], 60);
    },
    "ses_a",
    undefined,
  );
  assert.deepEqual(asked, [0, 49, 60]);
  assert.deepEqual(
    feed.notices.map((item) => item.eventId),
    [60],
  );
  assert.equal(feed.cursor, 60);
});

test("a later read continues from the cursor and keeps only the newest five notices", async () => {
  const previous = { cursor: 5, notices: [1, 2, 3, 4, 5].map(notice) };
  const asked: number[] = [];
  const feed = await readStepNotices(
    async (query) => {
      asked.push(query.afterEventId ?? 0);
      return query.afterEventId === 5 ? page([notice(6), notice(7)], 7) : page([], 7);
    },
    "ses_a",
    previous,
  );
  assert.deepEqual(asked, [5, 7]);
  assert.equal(feed.notices.length, STEP_NOTICE_WINDOW);
  assert.deepEqual(
    feed.notices.map((item) => item.eventId),
    [3, 4, 5, 6, 7],
  );
});
