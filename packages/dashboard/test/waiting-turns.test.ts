import assert from "node:assert/strict";
import { test } from "node:test";
import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import type { TurnPage } from "../src/api/port.ts";
import { newestTurnsKey, refreshTurnsMissing } from "../src/transcript-queries.ts";

test("a session read refreshes the turns only when it names a turn the page does not list", () => {
  const client = new QueryClient();
  const queryKey = newestTurnsKey("tenant-a", "ses_1");
  const listed: TurnPage["items"][number] = {
    turnId: "trn_1",
    tenantId: "tenant-a",
    sessionId: "ses_1",
    boxId: "box_1",
    state: "Running",
    lineCount: 0,
    createdAt: 1,
    updatedAt: 1,
  };
  client.setQueryData<InfiniteData<TurnPage>>(queryKey, {
    pages: [{ items: [listed], nextCursor: null }],
    pageParams: [undefined],
  });
  const invalidatedBy = (lastTurnId: string): boolean | undefined => {
    refreshTurnsMissing(client, "tenant-a", { sessionId: "ses_1", lastTurnId });
    return client.getQueryState(queryKey)?.isInvalidated;
  };

  assert.equal(invalidatedBy("trn_1"), false);
  assert.equal(invalidatedBy("trn_waiting"), true);
  client.clear();
});
