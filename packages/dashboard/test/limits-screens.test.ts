import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import type { EventListener } from "../src/api/port.ts";
import { fireEvent, renderApp, renderAppWithClient, screen, unregisterDom, waitFor, within } from "./app.ts";

const rate = (perMinute: number, burst: number) => ({ perMinute, burst });
const profile = {
  writes: { soft: rate(20, 50), hard: rate(40, 90) },
  reads: { soft: rate(70, 270), hard: rate(120, 450) },
  webhookDeliveries: { soft: rate(160, 340), hard: rate(270, 570) },
  hostFrames: { soft: rate(220, 300), hard: rate(370, 500) },
  usage: [],
};
const passed = {
  event: "SoftLimitPassed" as const,
  eventId: 1,
  tenantId: "tnt_a",
  createdAt: Date.now(),
  limit: "Writes" as const,
  scope: "Tenant" as const,
  softPerMinute: 70,
  used: 71,
  since: Date.now() - 48_000,
};
const triggersWait = {
  event: "WakeTriggersNearLimit" as const,
  eventId: 2,
  tenantId: "tnt_a",
  createdAt: Date.now(),
  sessionId: "ses_a",
  scope: "Tenant" as const,
  used: 71,
  soft: 70,
  hard: 120,
  holders: [{ sessionId: "ses_a", used: 17 }],
};

let controlPlane: Server;
let apiOrigin: string;
let root: Root | undefined;
let operator = false;
let signals: unknown[] = [];
let changes: unknown[] = [];

const answers: Record<string, (body: string) => unknown> = {
  "GET /v1/whoami": () => ({
    tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Configured", createdAt: 1, updatedAt: 1 },
    principal: {
      principalId: "prn_a",
      tenantId: "tnt_a",
      email: "user@example.com",
      role: "Owner",
      createdAt: 1,
      updatedAt: 1,
    },
    endpoint: "https://api.example.com",
    caller: { kind: "Person", principalId: "prn_a" },
    operator,
  }),
  "GET /v1/limits": () => ({
    source: "Configured",
    profile: { writesPerMinute: 40, hostFramesPerMinute: 370, usage: [] },
    limits: profile,
    signals,
  }),
  "PUT /v1/limits": (body) => {
    const own = JSON.parse(body);
    changes.push(own);
    return {
      source: "Custom",
      profile: { writesPerMinute: 40, hostFramesPerMinute: 370, usage: [] },
      limits: { ...profile, ...own },
      own,
    };
  },
  "GET /v1/deployment-limits": () => ({
    defaultTier: "Configured",
    free: profile,
    configured: profile,
    ceiling: { ...profile, writes: { soft: rate(70, 150), hard: rate(120, 250) } },
  }),
  "PATCH /v1/deployment-limits": (body) => {
    const { ceiling } = JSON.parse(body);
    changes.push({ ceiling });
    return { defaultTier: "Configured", free: profile, configured: profile, ceiling: { ...profile, ...ceiling } };
  },
};

before(async () => {
  controlPlane = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += String(chunk);
    const answer = answers[`${request.method} ${request.url}`];
    response.writeHead(answer === undefined ? 404 : 200, { "content-type": "application/json" });
    response.end(JSON.stringify(answer?.(body) ?? {}));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
});

after(async () => {
  root?.unmount();
  await new Promise((resolve) => setTimeout(resolve, 10));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

const setSoftWrites = async (table: string, value: string) => {
  const card = within(await screen.findByRole("table", { name: table }));
  fireEvent.click(card.getByRole("button", { name: "Edit Writes" }));
  const [soft] = await screen.findAllByLabelText("Per minute");
  assert.ok(soft);
  fireEvent.change(soft, { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
};

test("an Owner changes a limit of the tenant and only reads those of the deployment", async () => {
  root = renderApp(apiOrigin, "/t/tnt_a/settings");

  await setSoftWrites("Limits", "30");

  await screen.findByText("30 per minute, 50 at once");
  assert.deepEqual(changes, [{ writes: { soft: rate(30, 50), hard: rate(40, 90) } }]);
  const deployment = within(screen.getByRole("table", { name: "Configured defaults" }));
  assert.equal(deployment.queryByRole("button", { name: "Edit Writes" }), null);
  root.unmount();
});

test("an operator changes the ceiling of the deployment", async () => {
  operator = true;
  changes = [];
  root = renderApp(apiOrigin, "/t/tnt_a/settings");

  fireEvent.click(await screen.findByRole("button", { name: "Configured ceiling" }));
  await setSoftWrites("Configured ceiling", "60");

  await screen.findByText("60 per minute, 150 at once");
  assert.deepEqual(changes, [{ ceiling: { writes: { soft: rate(60, 150), hard: rate(120, 250) } } }]);
  root.unmount();
});

test("an open Overview page shows a passed soft limit when its event arrives", async () => {
  const listening = Promise.withResolvers<EventListener>();
  const rendered = renderAppWithClient(apiOrigin, "/t/tnt_a/overview", undefined, {
    followEvents: (listener) => {
      listening.resolve(listener);
      return { setTranscriptFollows: () => undefined, stop: () => undefined };
    },
  });
  root = rendered.root;
  const { onEvent } = await listening.promise;
  await screen.findByRole("heading", { name: "Overview" });
  await waitFor(() => assert.equal(rendered.client.isFetching(), 0));

  signals = [passed];
  onEvent(passed);
  await screen.findByText(/71 writes in 48 seconds/, {}, { timeout: 5_000 });

  signals = [triggersWait, passed];
  onEvent(triggersWait);
  await screen.findByText(/71 wake-up triggers waiting/, {}, { timeout: 5_000 });
});
