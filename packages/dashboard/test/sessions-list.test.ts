import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom } from "./app.ts";
import { page } from "./page.ts";

const { act } = await import("react");

const OLDEST = Date.parse("2026-11-01T00:00:00Z");

const session = (index: number) => {
  const sessionId = `ses_${String(index).padStart(3, "0")}`;
  const createdAt = OLDEST + index * 60_000;
  const name = `old ${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + (index % 26))}`;
  return {
    sessionId,
    name,
    tenantId: "tnt_a",
    principalId: "prn_a",
    hostId: "hst_a",
    boxId: `box_${sessionId}`,
    personaId: "prs_a",
    repository: "https://github.com/owner/repo-name",
    origin: { kind: "Prompt" },
    startedBy: { kind: "Person", principalId: "prn_a" },
    tags: [],
    harness: "ClaudeCode",
    harnessVersion: "2.1.4",
    model: "claude-opus-5-5",
    state: "Archived",
    lastTurnId: `trn_${sessionId}`,
    lastTurnState: "Completed",
    lastTurnAt: "2026-12-01T12:00:00Z",
    lastTurn: {
      turnId: `trn_${sessionId}`,
      tenantId: "tnt_a",
      sessionId,
      boxId: `box_${sessionId}`,
      state: "Completed",
      lineCount: 1,
      createdAt: 1,
      updatedAt: 2,
    },
    boxRetention: "Auto",
    boxMemoryMib: 4096,
    createdAt,
    updatedAt: createdAt,
  };
};

test("the sessions screen loads one page at a time and fetches the next page only when asked for more", async (t) => {
  const all = Array.from({ length: 51 }, (_, index) => session(index));
  const nextCursor = "12345:boundary+id";
  const nextRequest = `/v1/sessions?order=UpdatedDescending&limit=50&withTotal=false&after=${encodeURIComponent(nextCursor)}`;
  const pages: Record<string, unknown> = {
    "/v1/sessions?order=UpdatedDescending&limit=50&withTotal=false": { items: all.slice(0, 49), nextCursor },
    [nextRequest]: { items: all.slice(49), nextCursor: null },
  };
  const requests: string[] = [];
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const key = url.pathname + url.search;
    if (key in pages) {
      requests.push(key);
      return reply(200, pages[key]);
    }
    if (["/v1/hosts", "/v1/personas", "/v1/members", "/v1/triggers"].includes(url.pathname))
      return reply(200, page([]));
    return reply(404, {
      type: "about:blank",
      title: "Not found",
      status: 404,
      code: "NotFound",
      detail: "No stub.",
      fix: "None.",
    });
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  let root: Root | undefined;
  t.after(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await act(async () => root?.unmount());
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
    await unregisterDom();
  });
  root = renderApp(apiOrigin, "/t/tnt_a/sessions");

  const loadMore = await screen.findByText("Show more sessions", { selector: "button" }, { timeout: 60_000 });
  assert.deepEqual(requests, ["/v1/sessions?order=UpdatedDescending&limit=50&withTotal=false"]);
  assert.equal(screen.queryByText("old by"), null);

  fireEvent.click(loadMore);
  await screen.findByText("old by", undefined, { timeout: 10_000 });
  assert.deepEqual(requests, ["/v1/sessions?order=UpdatedDescending&limit=50&withTotal=false", nextRequest]);
  assert.equal(screen.queryByText("Show more sessions", { selector: "button" }), null);
});
