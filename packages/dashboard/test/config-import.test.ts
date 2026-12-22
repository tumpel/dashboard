import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { json } from "node:stream/consumers";
import { after, before, test } from "node:test";
import { fireEvent, type RenderedApp, renderAppWithClient, screen, unregisterDom } from "./app.ts";
import { page } from "./page.ts";

const config = { personas: [], secretSets: [], hosts: [], triggers: [] };

const plan = {
  changes: [{ action: "Delete", resource: "Trigger", name: "nightly", description: "delete trigger nightly (trg_a)" }],
};

let controlPlane: Server;
let app: RenderedApp;
const sent: unknown[] = [];

before(async () => {
  controlPlane = createHttpServer(async (request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.url?.startsWith("/v1/tenant-config/")) {
      sent.push(((await json(request)) as { config: unknown }).config);
      return reply(200, plan);
    }
    if (request.url === "/v1/secret-sets") return reply(200, page([]));
    reply(404, {
      type: "about:blank",
      title: "Not found",
      status: 404,
      code: "NotFound",
      detail: "No stub.",
      fix: "None.",
    });
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
});

after(async () => {
  app.root.unmount();
  app.client.clear();
  await new Promise((resolve) => setImmediate(resolve));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

test("a config that leaves out optional lists plans and applies as written, and its deletes name their resource", async () => {
  app = renderAppWithClient(`http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`, "/t/tnt_a/secrets");

  fireEvent.change(await screen.findByLabelText(/Tenant config file/), {
    target: { files: [new File([JSON.stringify(config)], "tenant.json", { type: "application/json" })] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Show the plan" }));
  await screen.findByText("The file leaves out trigger nightly: applying it deletes it.");
  fireEvent.click(await screen.findByRole("button", { name: "Apply" }));
  await screen.findByText("Applied tenant.json");

  assert.deepEqual(sent, [config, config]);
});
