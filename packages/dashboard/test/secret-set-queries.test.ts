import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { createHttpApi } from "../src/api/http.ts";
import { secretSetOptions, secretSetsOptions } from "../src/secret-set-queries.ts";

const secretSet = (secretSetId: string, name: string): Record<string, unknown> => ({
  secretSetId,
  tenantId: "tenant-a",
  name,
  keys: [{ kind: "Variable", name: "NPM_TOKEN", updatedAt: 1 }],
  createdAt: 1,
  updatedAt: 1,
});

test("the secret sets list reads the whole server list in the server's order", async (t) => {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url.pathname + url.search);
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname === "/v1/secret-sets") {
      response.end(JSON.stringify([secretSet("sst_new", "NEWER"), secretSet("sst_old", "OLDER")]));
      return;
    }
    if (url.pathname === "/v1/secret-sets/sst_old") {
      response.end(JSON.stringify(secretSet("sst_old", "OLDER")));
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
  const list = await client.fetchQuery(secretSetsOptions(api, "tenant-a"));
  assert.deepEqual(
    list.map((set) => set.name),
    ["NEWER", "OLDER"],
  );
  const detail = await client.fetchQuery(secretSetOptions(api, "tenant-a", "sst_old"));
  assert.equal(detail.name, "OLDER");
  assert.deepEqual(requests, ["/v1/secret-sets", "/v1/secret-sets/sst_old"]);
});
