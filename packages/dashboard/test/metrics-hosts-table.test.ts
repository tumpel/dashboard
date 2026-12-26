import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom } from "./app.ts";
import { page } from "./page.ts";

const { act } = await import("react");

test("the hosts table opens in the order of the names and marks the column that sorts it", async (t) => {
  const point = (sum: number, count: number) => ({
    bucketStart: "2026-12-14T12:00:00+00:00",
    count,
    sum,
    min: sum,
    max: sum,
    p50: sum,
    p90: sum,
    p99: sum,
  });
  const hostIdValues = ["hst_c", "hst_a", "hst_b"];
  const host = (hostId: string, name: string) => ({
    hostId,
    tenantId: "tnt_a",
    name,
    state: "Online",
    presence: "Online",
    heardAt: "2026-12-15T11:00:00.000Z",
    negotiatedChannelProtocol: 44,
    usage: {
      loadAverage: 1.2,
      memoryAvailableMib: 9_812,
      diskBudgetMib: 262_144,
      diskHeldMib: 32_768,
      memoryBudgetMib: 65_536,
      memoryHeldMib: 8_192,
    },
    architecture: "Amd64",
    cpuCount: 16,
    memoryBytes: 64 * 1024 ** 3,
    health: "Healthy",
    reportedHealth: "Healthy",
    publicKey: "placeholder-public-key",
    supervisorVersion: "0.9.2",
    labels: [],
    memoryOversubscriptionPercent: 25,
    diskOversubscriptionPercent: 100,
    supervisorUpdateStep: { state: "NotReported" },
    supervisorUpdateFailure: { state: "NotReported" },
    channelProtocol: { state: "NotReported" },
    guestProtocol: { state: "NotReported" },
    createdAt: 1,
    updatedAt: 1,
  });
  const hosts = [host("hst_a", "zeta-host"), host("hst_b", "alpha-host"), host("hst_c", "mid-host")];
  const facet = (dimension: string, values: string[]) => ({
    dimension,
    values: values.map((value, index) => ({ value, seriesCount: index + 2 })),
  });
  const hostEntry = (metric: string, unit: string) => ({
    metric,
    unit,
    kind: "Sample",
    description: metric,
    facets: [facet("hostId", hostIdValues)],
  });
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/hosts") return reply(200, page(hosts));
    if (url.pathname === "/v1/metrics") {
      return reply(200, {
        metrics: [
          hostEntry("host.cpu.busy", "1"),
          hostEntry("host.memory.available", "MiB"),
          hostEntry("host.memory.total", "MiB"),
          hostEntry("host.load.1m", "1"),
          hostEntry("host.boxes.running", "{box}"),
          hostEntry("host.boxes.warm", "{box}"),
          hostEntry("telemetry.dropped", "{point}"),
        ],
      });
    }
    const series = url.pathname.match(/^\/v1\/metrics\/(.+)\/series$/);
    if (series !== null) {
      const metric = decodeURIComponent(series[1] ?? "");
      if (metric === "telemetry.dropped") return reply(200, { metric, unit: "{point}", bucket: "Hour", series: [] });
      return reply(200, {
        metric,
        unit: "1",
        bucket: "Hour",
        series: hostIdValues.map((hostId) => ({ group: { hostId }, points: [point(1, 1)] })),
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
  root = renderApp(apiOrigin, "/t/tnt_a/metrics/hosts");

  await screen.findByRole("link", { name: "alpha-host" }, { timeout: 60_000 });
  const hostOrder = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelector("td")?.textContent);
  assert.deepEqual(hostOrder(), ["alpha-host", "mid-host", "zeta-host"]);

  const hostHeader = screen.getByRole("columnheader", { name: /Host/ });
  assert.equal(hostHeader.getAttribute("aria-sort"), "ascending");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "CPU busy" }));
  });
  assert.equal(hostHeader.getAttribute("aria-sort"), "none");
  assert.equal(screen.getByRole("columnheader", { name: "CPU busy" }).getAttribute("aria-sort"), "descending");
});
