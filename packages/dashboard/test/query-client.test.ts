import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { createServer as createViteServer } from "vite";

const vite = await createViteServer({
  root: join(import.meta.dirname, ".."),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  ssr: { noExternal: [/^@tanstack\//], resolve: { conditions: ["tumpel-source", "browser", "development"] } },
});
const { createQueryClient, createSignedOutStore } = (await vite.ssrLoadModule(
  "/src/context.tsx",
)) as typeof import("../src/context.tsx");
const { ApiFailure } = (await vite.ssrLoadModule("/src/api/port.ts")) as typeof import("../src/api/port.ts");
await vite.close();

test("a signed-out failure keeps refetch on window focus and reconnect switched off", async () => {
  const signedOut = createSignedOutStore();
  const client = createQueryClient(signedOut);
  const failure = new ApiFailure({
    kind: "Problem",
    status: 401,
    problem: {
      code: "SignedOut",
      title: "Not signed in",
      detail: "this device or access token is missing, unknown, expired or revoked",
      fix: "Sign the dashboard in again",
    },
  });
  await client
    .fetchQuery({ queryKey: ["tnt_a", "personas"], queryFn: () => Promise.reject(failure) })
    .catch(() => undefined);
  assert.equal(signedOut.get(), true);
  const queries = client.getDefaultOptions().queries ?? {};
  assert.equal(queries.retry, false);
  assert.equal(queries.refetchOnWindowFocus, false);
  assert.equal(queries.refetchOnReconnect, false);
  assert.equal(queries.enabled, false);
});
