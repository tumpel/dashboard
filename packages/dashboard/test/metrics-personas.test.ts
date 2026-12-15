import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";

const { act } = await import("react");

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

const entry = (metric: string, unit: string, kind: string) => ({
  metric,
  unit,
  kind,
  description: metric,
  facets: [],
});

const seriesOf = (metric: string, unit: string, series: { group: Record<string, string>; points: unknown[] }[]) => ({
  metric,
  unit,
  bucket: "Hour",
  series,
});

const perPersona = (metric: string, unit: string) =>
  seriesOf(metric, unit, [
    { group: { personaId: "prs_a" }, points: [point(1, 1)] },
    { group: { personaId: "prs_b" }, points: [point(1, 1)] },
  ]);

const SERIES: Record<string, ReturnType<typeof seriesOf>> = {
  "turn.tokens": perPersona("turn.tokens", "{token}"),
  "turn.duration": seriesOf("turn.duration", "s", [
    { group: { personaId: "prs_a", personaName: "Builder" }, points: [point(7200, 2)] },
    { group: { personaId: "prs_b", personaName: "Writer" }, points: [point(3600, 1)] },
    { group: { personaId: "Other", personaName: "Other" }, points: [point(1800, 1)] },
  ]),
  "change.lines": perPersona("change.lines", "{line}"),
  "change.merged": seriesOf("change.merged", "{change}", [
    { group: { personaId: "prs_a", personaName: "Builder" }, points: [point(1, 1)] },
    { group: { personaId: "prs_b", personaName: "Writer" }, points: [point(3, 3)] },
  ]),
};

test("the persona table shows one sortable row per persona and links each persona to its sessions", async (t) => {
  const requests: { metric: string; filter: string[]; groupBy: string[] }[] = [];
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/hosts") return reply(200, []);
    if (url.pathname === "/v1/metrics") {
      return reply(200, {
        metrics: [
          entry("turn.tokens", "{token}", "Turn"),
          entry("turn.duration", "s", "Turn"),
          entry("change.lines", "{line}", "Turn"),
          entry("change.merged", "{change}", "Sample"),
        ],
      });
    }
    const metric = url.pathname.match(/^\/v1\/metrics\/([^/]+)\/series$/)?.[1];
    const series = metric === undefined ? undefined : SERIES[metric];
    if (metric !== undefined && series !== undefined) {
      requests.push({
        metric,
        filter: url.searchParams.getAll("filter"),
        groupBy: url.searchParams.getAll("groupBy"),
      });
      return reply(200, series);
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

  await screen.findByRole("link", { name: "Builder" }, { timeout: 60_000 });
  const personaOrder = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelector("td")?.textContent);
  assert.deepEqual(personaOrder(), ["Builder", "Writer", "Other personas"]);
  assert.equal(screen.queryByRole("link", { name: "Other personas" }), null);

  const builder = screen.getByRole("link", { name: "Builder" });
  const writer = screen.getByRole("link", { name: "Writer" });
  assert.equal(builder.getAttribute("href"), "/t/tnt_a/sessions?personaId=prs_a");
  assert.equal(writer.getAttribute("href"), "/t/tnt_a/sessions?personaId=prs_b");

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Changes merged" }));
  });
  await waitFor(() => assert.deepEqual(personaOrder(), ["Writer", "Builder", "Other personas"]));

  const tokenKinds = requests.filter(({ metric }) => metric === "turn.tokens").flatMap(({ filter }) => filter);
  assert.deepEqual(tokenKinds.sort(), [
    "tokenKind:CacheRead",
    "tokenKind:CacheWrite",
    "tokenKind:Input",
    "tokenKind:Output",
  ]);
  for (const { metric, groupBy } of requests) {
    if (metric === "turn.tokens" || metric === "change.lines") assert.deepEqual(groupBy, ["personaId"], metric);
  }
});
