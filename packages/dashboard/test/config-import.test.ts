import assert from "node:assert/strict";
import { test } from "node:test";
import { fireEvent, renderAppWithClient, screen, unregisterDom } from "./app.ts";
import { page } from "./page.ts";

test("a config that leaves out optional lists plans and applies as written, and its deletes name their resource", async (t) => {
  const config = { personas: [], secretSets: [], hosts: [], triggers: [] };
  const plan = {
    changes: [
      { action: "Delete", resource: "Trigger", name: "nightly", description: "delete trigger nightly (trg_a)" },
    ],
  };
  const posts: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (request: Request) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/v1/secret-sets") return Response.json(page([]));
    if (!pathname.startsWith("/v1/tenant-config/")) {
      return Response.json(
        { type: "about:blank", title: "Not found", status: 404, code: "NotFound", detail: "No stub.", fix: "None." },
        { status: 404 },
      );
    }
    posts.push([request.method, pathname, (await request.json()).config]);
    return Response.json(plan);
  });
  const { root, client } = renderAppWithClient("https://api.example.com", "/t/tnt_a/secrets");
  t.after(async () => {
    root.unmount();
    client.clear();
    await new Promise((resolve) => setImmediate(resolve));
    await unregisterDom();
  });

  fireEvent.change(await screen.findByLabelText(/Tenant config file/), {
    target: { files: [new File([JSON.stringify(config)], "tenant.json", { type: "application/json" })] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Show the plan" }));
  await screen.findByText("The file leaves out trigger nightly: applying it deletes it.");
  fireEvent.click(await screen.findByRole("button", { name: "Apply" }));
  await screen.findByText("Applied tenant.json");

  assert.deepEqual(posts, [
    ["POST", "/v1/tenant-config/plan", config],
    ["POST", "/v1/tenant-config/apply", config],
  ]);
});
