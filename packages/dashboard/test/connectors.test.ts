import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import type { Connector, ConnectorStatus } from "../src/api/port.ts";
import {
  AUTHORIZATION_READ_MS,
  authorizationSettled,
  connectorsOptions,
  type PendingAuthorization,
} from "../src/connectors.ts";

const pending = (before: PendingAuthorization["before"]): PendingAuthorization => ({
  connectorId: "con_1",
  before,
  authorizeUrl: "https://auth.example.com/authorize",
  callbackDueAt: "2026-11-15T14:17:11+01:00",
});

test("an authorization settles when the connector connects or fails after it started", () => {
  const fresh = pending({ state: "NotConnected" });
  assert.equal(authorizationSettled(fresh, { state: "NotConnected" }), false);
  assert.equal(authorizationSettled(fresh, { state: "Connected", connectedAt: "2026-11-15T14:08:00+01:00" }), true);
  assert.equal(
    authorizationSettled(fresh, {
      state: "AuthorizationFailed",
      reason: "AuthorizationDenied",
      detail: "declined",
      failedAt: "2026-11-15T14:08:00+01:00",
    }),
    true,
  );
});

test("a reauthorization waits until the connection or failure is a new one", () => {
  const connected = pending({ state: "Connected", connectedAt: "2026-11-01T10:00:00+01:00" });
  assert.equal(
    authorizationSettled(connected, { state: "Connected", connectedAt: "2026-11-01T10:00:00+01:00" }),
    false,
  );
  assert.equal(authorizationSettled(connected, { state: "Connected", connectedAt: "2026-11-15T14:08:00+01:00" }), true);
  const failed = pending({
    state: "AuthorizationFailed",
    reason: "RefreshRefused",
    detail: "revoked",
    failedAt: "2026-11-10T10:00:00+01:00",
  });
  assert.equal(authorizationSettled(failed, failed.before), false);
});

test("a pending authorization reads once on return after the grace period even when the interval stops", async (t) => {
  const start = Date.parse("2026-11-15T14:00:00Z");
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: start });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } },
  });
  client.mount();
  let reads = 0;
  let status: ConnectorStatus = { state: "NotConnected" };
  const api = {
    listConnectors: async (): Promise<Connector[]> => {
      reads += 1;
      return [
        {
          connectorId: "con_1",
          tenantId: "tnt_1",
          name: "Issue tracker",
          url: "https://mcp.tracker.example.com/mcp",
          auth: "OAuth",
          status,
          createdAt: start,
          updatedAt: start,
        },
      ];
    },
  };
  const awaiting: PendingAuthorization = {
    connectorId: "con_1",
    before: { state: "NotConnected" },
    authorizeUrl: "https://auth.example.com/authorize",
    callbackDueAt: "2026-11-15T14:10:00Z",
  };
  focusManager.setFocused(true);
  const loaded = Promise.withResolvers<void>();
  const settled = Promise.withResolvers<ConnectorStatus>();
  const observer = new QueryObserver(client, connectorsOptions(api, "tnt_1", awaiting));
  const unsubscribe = observer.subscribe(({ data }) => {
    if (data === undefined) return;
    loaded.resolve();
    const current = data[0]?.status;
    if (current !== undefined && authorizationSettled(awaiting, current)) settled.resolve(current);
  });
  t.after(() => {
    unsubscribe();
    client.unmount();
    client.clear();
    focusManager.setFocused(undefined);
  });
  await loaded.promise;
  assert.equal(reads, 1);

  focusManager.setFocused(false);
  status = { state: "Connected", connectedAt: "2026-11-15T14:09:00Z" };
  t.mock.timers.tick(11 * 60_000);
  await setImmediate();
  assert.equal(reads, 1);

  focusManager.setFocused(true);
  observer.setOptions(connectorsOptions(api, "tnt_1", awaiting));
  const updated = await settled.promise;
  assert.equal(reads, 2);
  assert.equal(updated.state, "Connected");

  t.mock.timers.tick(AUTHORIZATION_READ_MS * 3);
  await setImmediate();
  assert.equal(reads, 2);

  observer.setOptions(connectorsOptions(api, "tnt_1", null));
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await setImmediate();
  assert.equal(reads, 2);
});

test("a failed connector read does not retry on return while waiting for approval", async (t) => {
  const start = Date.parse("2026-11-15T14:00:00Z");
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: start });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } },
  });
  client.mount();
  let reads = 0;
  const api = {
    listConnectors: async (): Promise<Connector[]> => {
      reads += 1;
      throw new Error("rate limited");
    },
  };
  const awaiting: PendingAuthorization = {
    connectorId: "con_1",
    before: { state: "NotConnected" },
    authorizeUrl: "https://auth.example.com/authorize",
    callbackDueAt: "2026-11-15T14:10:00Z",
  };
  focusManager.setFocused(true);
  const failed = Promise.withResolvers<void>();
  const observer = new QueryObserver(client, connectorsOptions(api, "tnt_1", awaiting));
  const unsubscribe = observer.subscribe(({ isError }) => {
    if (isError) failed.resolve();
  });
  t.after(() => {
    unsubscribe();
    client.unmount();
    client.clear();
    focusManager.setFocused(undefined);
  });
  await failed.promise;
  assert.equal(reads, 1);

  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await setImmediate();
  assert.equal(reads, 1);
});
