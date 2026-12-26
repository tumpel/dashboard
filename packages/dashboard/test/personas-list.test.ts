import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";
import { page } from "./page.ts";

const { act } = await import("react");

test("a link to the personas opens its search, order and page, a row shows every secret set and the table sorts by last use", async (t) => {
  const planner = {
    personaId: "prs_a",
    tenantId: "tnt_a",
    name: "planner",
    harness: "ClaudeCode",
    secretSetId: "sst_a",
    secretSetIds: ["sst_a", "sst_b"],
    connectorIds: [],
    toolIds: [],
    files: [],
    boxRetention: "Auto",
    sessionLifecycle: {},
    resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
    tumpelMcp: false,
    boxDiskMib: 1024,
    createdAt: 1,
    updatedAt: Date.parse("2026-12-12T07:00:00Z"),
  };
  const secretSet = (secretSetId: string, name: string) => ({
    secretSetId,
    tenantId: "tnt_a",
    name,
    keys: [],
    createdAt: 1,
    updatedAt: 1,
  });
  const reads: Record<string, string>[] = [];
  let lastPageEmptied = false;
  let held = Promise.resolve();
  const holdPages = () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    held = promise;
    return resolve;
  };
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/personas") {
      reads.push(Object.fromEntries(url.searchParams));
      const answer = url.searchParams.has("after")
        ? { items: lastPageEmptied ? [] : [planner], nextCursor: null, total: 51 }
        : { items: [planner], nextCursor: "cursor-2", total: 51 };
      return void held.then(() => reply(200, answer));
    }
    if (url.pathname === "/v1/secret-sets") {
      return reply(200, page([secretSet("sst_a", "anthropic"), secretSet("sst_b", "github")]));
    }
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
  const app = renderAppWithClient(
    apiOrigin,
    "/t/tnt_a/personas?q=plan&order=NameAscending&after=cursor-1&after=cursor-2",
  );
  root = app.root;

  const row = (await screen.findByRole("link", { name: "github" }, { timeout: 20_000 })).closest("tr");
  assert.match(row?.textContent ?? "", /planner.*anthropic, github.*never/);
  assert.deepEqual(reads, [
    { search: "plan", order: "NameAscending", after: "cursor-2", limit: "25", withTotal: "true" },
  ]);
  assert.equal(screen.getByRole("columnheader", { name: "Persona" }).getAttribute("aria-sort"), "ascending");
  assert.ok(screen.getByText("51 to 51 of 51"));

  const releaseSorted = holdPages();
  fireEvent.click(screen.getByRole("button", { name: "Persona" }));
  await waitFor(() =>
    assert.deepEqual(reads.slice(1), [{ search: "plan", order: "NameDescending", limit: "25", withTotal: "true" }]),
  );
  const rangeWhileSorting = screen.queryByText("51 to 51 of 51");
  releaseSorted();
  assert.ok(rangeWhileSorting);
  await screen.findByText("1 to 1 of 51");
  lastPageEmptied = true;
  const releaseNext = holdPages();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() =>
    assert.deepEqual(reads[2], {
      search: "plan",
      order: "NameDescending",
      after: "cursor-2",
      limit: "25",
      withTotal: "true",
    }),
  );
  const rangeWhileLoading = screen.queryByText("1 to 1 of 51");
  releaseNext();
  assert.ok(rangeWhileLoading);
  await waitFor(() => {
    assert.ok(screen.getByText("1 to 1 of 51"));
    assert.equal(screen.getByRole("button", { name: "Previous" }).getAttribute("aria-disabled"), "true");
    assert.equal(app.client.isFetching(), 0);
  });
  fireEvent.click(screen.getByRole("button", { name: "Last used" }));
  await waitFor(() =>
    assert.deepEqual(reads.at(-1), { search: "plan", order: "LastUsedDescending", limit: "25", withTotal: "true" }),
  );
});
