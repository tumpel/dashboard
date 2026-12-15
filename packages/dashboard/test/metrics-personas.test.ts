import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";

const { act } = await import("react");

test("the persona table sorts by the chosen column and links each persona to its sessions", async (t) => {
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
  const duration = {
    metric: "turn.duration",
    unit: "s",
    bucket: "Hour",
    series: [
      { group: { personaId: "prs_a" }, points: [point(3600, 1)] },
      { group: { personaId: "prs_b" }, points: [point(7200, 2)] },
      { group: { personaId: "prs_c" }, points: [point(1800, 1)] },
    ],
  };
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
    tumpelMcp: false,
    files: [],
    createdAt: 1,
    updatedAt: 1,
  });
  const personas = [persona("prs_a", "Builder"), persona("prs_b", "Writer")];
  const controlPlane: Server = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/v1/hosts") return reply(200, []);
    if (url.pathname === "/v1/personas") return reply(200, personas);
    if (url.pathname === "/v1/metrics") {
      return reply(200, {
        metrics: [{ metric: "turn.duration", unit: "s", kind: "Turn", description: "Turn duration", facets: [] }],
      });
    }
    if (url.pathname === "/v1/metrics/turn.duration/series") return reply(200, duration);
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

  const personaOrder = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelector("td")?.textContent);

  await screen.findByRole("link", { name: "Builder" }, { timeout: 60_000 });
  assert.deepEqual(personaOrder(), ["Writer", "Builder", "Deleted persona"]);
  assert.equal(screen.getByRole("link", { name: "Builder" }).getAttribute("href"), "/t/tnt_a/sessions?personaId=prs_a");
  assert.equal(screen.getByRole("link", { name: "Writer" }).getAttribute("href"), "/t/tnt_a/sessions?personaId=prs_b");
  assert.equal(
    screen.getByRole("link", { name: "Deleted persona" }).getAttribute("href"),
    "/t/tnt_a/sessions?personaId=prs_c",
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
  });
  await waitFor(() => assert.deepEqual(personaOrder(), ["Builder", "Deleted persona", "Writer"]));
});
