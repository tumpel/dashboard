import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import { latestPrebuildsOptions, prebuildListOptions } from "../src/prebuild-queries.ts";

const digest = (seed: string): string => seed.repeat(64).slice(0, 64);

const prebuild = (
  prebuildId: string,
  repository: string,
  status: Record<string, unknown>,
  startedAt: string,
): Record<string, unknown> => ({
  prebuildId,
  tenantId: "tenant-a",
  personaId: "prs_placeholder01",
  repository,
  inputDigest: digest(prebuildId.endsWith("new") ? "a" : "b"),
  guestImageDigest: digest("7c"),
  configSource: "RepositoryFile",
  status,
  startedAt,
  logUrl: `https://github.com/owner/${prebuildId}/actions/runs/1`,
  createdAt: Date.parse(startedAt),
  updatedAt: Date.parse(startedAt),
});

const REPOSITORY = "https://github.com/owner/repo-name";

test("the prebuild list sends the repository to the server and keeps the server's newest-first order", async (t) => {
  const requests: string[] = [];
  const newestFirst = [
    prebuild("pbd_new", REPOSITORY, { state: "Building" }, "2026-11-15T14:01:00+01:00"),
    prebuild(
      "pbd_old",
      REPOSITORY,
      { state: "Done", layerDigest: digest("3f"), layerSizeBytes: 1024, finishedAt: "2026-11-15T13:09:00+01:00" },
      "2026-11-15T13:02:00+01:00",
    ),
  ];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname === "/v1/prebuilds") {
      response.end(JSON.stringify(url.searchParams.get("repository") === REPOSITORY ? newestFirst : []));
      return;
    }
    response.end(JSON.stringify([]));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const api = createHttpApi(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    () => undefined,
  );

  const client = new QueryClient();
  t.after(() => client.clear());
  const data = await client.fetchQuery(prebuildListOptions(api, "tenant-a", REPOSITORY));
  assert.deepEqual(
    data.map((row) => row.prebuildId),
    ["pbd_new", "pbd_old"],
  );
  assert.deepEqual(requests, [`/v1/prebuilds?repository=${encodeURIComponent(REPOSITORY)}`]);
});

test("the latest prebuilds list reads the server order without filtering a loaded slice", async (t) => {
  const requests: string[] = [];
  const latest = [
    prebuild(
      "pbd_failed",
      "https://github.com/owner/other-repo",
      { state: "Failed", phase: "Build", finishedAt: "2026-11-15T12:44:00+01:00" },
      "2026-11-15T12:40:00+01:00",
    ),
    prebuild(
      "pbd_done",
      REPOSITORY,
      { state: "Done", layerDigest: digest("3f"), layerSizeBytes: 1024, finishedAt: "2026-11-15T13:09:00+01:00" },
      "2026-11-15T13:02:00+01:00",
    ),
  ];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(url.pathname === "/v1/prebuilds/latest" ? latest : []));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const api = createHttpApi(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    "tenant-a",
    async () => ({ kind: "Token", token: "token" }),
    () => undefined,
  );

  const client = new QueryClient();
  t.after(() => client.clear());
  const data = await client.fetchQuery(latestPrebuildsOptions(api, "tenant-a"));
  assert.deepEqual(
    data.map((row) => row.status.state),
    ["Failed", "Done"],
  );
  assert.deepEqual(requests, ["/v1/prebuilds/latest"]);
});
