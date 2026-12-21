import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom, waitFor, within } from "./app.ts";
import { page } from "./page.ts";

const { act } = await import("react");

const PAIRS = [
  { personaId: "prs_a", model: "model-x", sum: 3600, count: 1 },
  { personaId: "prs_a", model: "model-y", sum: 600, count: 1 },
  { personaId: "prs_b", model: "model-x", sum: 7200, count: 2 },
  { personaId: "prs_c", model: "model-y", sum: 1800, count: 1 },
];

test("the persona table sorts, expands a persona into one row per model and lists models beside it", async (t) => {
  const point = (sum: number, count: number) => ({
    bucketStart: "2026-12-14T00:00:00+00:00",
    count,
    sum,
    min: sum,
    max: sum,
    p50: sum,
    p90: sum,
    p99: sum,
  });
  const persona = (personaId: string, name: string) => ({
    personaId,
    tenantId: "tnt_a",
    name,
    harness: "ClaudeCode",
    secretSetId: "sst_a",
    secretSetIds: ["sst_a"],
    connectorIds: [],
    toolIds: [],
    boxRetention: "Auto",
    sessionLifecycle: {},
    resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
    tumpelMcp: false,
    files: [],
    createdAt: 1,
    updatedAt: 1,
  });
  const personas = [persona("prs_a", "Builder"), persona("prs_b", "Writer")];
  const seriesRequests: { groupBy: string[]; filter: string[] }[] = [];
  const paramsOf = (url: URL, key: string): string[] =>
    url.searchParams.getAll(key).flatMap((value) => value.split(","));
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/hosts") return reply(200, page([]));
    if (url.pathname === "/v1/personas") return reply(200, page(personas));
    if (url.pathname === "/v1/metrics") {
      return reply(200, {
        metrics: [{ metric: "turn.duration", unit: "s", kind: "Turn", description: "Turn duration", facets: [] }],
      });
    }
    if (url.pathname === "/v1/metrics/turn.duration/series") {
      const groupBy = paramsOf(url, "groupBy");
      const filter = paramsOf(url, "filter");
      seriesRequests.push({ groupBy, filter });
      const personaFilter = filter.find((entry) => entry.startsWith("personaId:"));
      const scoped =
        personaFilter === undefined
          ? PAIRS
          : PAIRS.filter((pair) => pair.personaId === personaFilter.slice("personaId:".length));
      const byGroup = new Map<string, { sum: number; count: number }>();
      for (const pair of scoped) {
        const key = groupBy.includes("personaId") ? pair.personaId : pair.model;
        const aggregate = byGroup.get(key) ?? { sum: 0, count: 0 };
        aggregate.sum += pair.sum;
        aggregate.count += pair.count;
        byGroup.set(key, aggregate);
      }
      return reply(200, {
        metric: "turn.duration",
        unit: "s",
        bucket: "Hour",
        series: [...byGroup.entries()].map(([key, aggregate]) => ({
          group: groupBy.includes("personaId") ? { personaId: key } : { model: key },
          points: [point(aggregate.sum, aggregate.count)],
        })),
      });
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
  root = renderApp(apiOrigin, "/t/tnt_a/metrics/personas");

  const rowsOf = (name: string) =>
    within(screen.getByRole("table", { name }))
      .getAllByRole("row")
      .slice(1)
      .map((row) => {
        const cells = row.querySelectorAll("td");
        return [cells[0]?.textContent, cells[cells.length - 1]?.textContent];
      });

  await screen.findByRole("link", { name: "Builder" }, { timeout: 60_000 });
  assert.deepEqual(rowsOf("Personas"), [
    ["Writer", "2 h"],
    ["Builder", "1.17 h"],
    ["Deleted persona", "0.5 h"],
  ]);
  assert.deepEqual(rowsOf("Models"), [
    ["model-x", "3 h"],
    ["model-y", "0.67 h"],
  ]);
  assert.ok(seriesRequests.some((request) => request.groupBy.includes("personaId")));
  assert.ok(
    seriesRequests.some((request) => request.groupBy.includes("model") && !request.groupBy.includes("personaId")),
  );
  assert.equal(screen.getByRole("link", { name: "Builder" }).getAttribute("href"), "/t/tnt_a/sessions?personaId=prs_a");
  assert.equal(screen.getByRole("link", { name: "Writer" }).getAttribute("href"), "/t/tnt_a/sessions?personaId=prs_b");
  assert.equal(
    screen.getByRole("link", { name: "Deleted persona" }).getAttribute("href"),
    "/t/tnt_a/sessions?personaId=prs_c",
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Show models for Builder" }));
  });
  await waitFor(() =>
    assert.deepEqual(rowsOf("Personas"), [
      ["Writer", "2 h"],
      ["Builder", "1.17 h"],
      ["model-x", "1 h"],
      ["model-y", "0.17 h"],
      ["Deleted persona", "0.5 h"],
    ]),
  );
  assert.ok(
    seriesRequests.some(
      (request) =>
        request.groupBy.includes("model") &&
        !request.groupBy.includes("personaId") &&
        request.filter.includes("personaId:prs_a"),
    ),
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
  });
  await waitFor(() =>
    assert.deepEqual(rowsOf("Personas"), [
      ["Builder", "1.17 h"],
      ["model-x", "1 h"],
      ["model-y", "0.17 h"],
      ["Deleted persona", "0.5 h"],
      ["Writer", "2 h"],
    ]),
  );
});
