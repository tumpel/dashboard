import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";

process.env.TZ = "UTC";

const whoami = {
  tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Free", createdAt: 1, updatedAt: 1 },
  principal: {
    principalId: "prn_a",
    tenantId: "tnt_a",
    email: "user@example.com",
    role: "Owner",
    createdAt: 1,
    updatedAt: 1,
  },
};

const trigger = (fields: Record<string, unknown>) => ({
  tenantId: "tnt_a",
  personaId: "prs_a",
  model: "claude-opus-5-5",
  principalId: "prn_a",
  prompt: "Restart the sessions whose limit has reset.",
  createdAt: 1,
  updatedAt: 1,
  ...fields,
});

const weekday = trigger({
  triggerId: "trg_weekday",
  name: "weekday-wake-up",
  source: {
    kind: "Schedule",
    when: { kind: "Cron", expression: "0 9 * * 1-5", timeZone: "UTC" },
    repository: "https://github.com/owner/repo",
    state: { kind: "Armed", nextRunAt: "2026-12-14T09:00:00Z" },
    lastRun: { kind: "Ran", dueAt: "2026-12-11T09:00:00Z", firedAt: "2026-12-11T09:00:02Z" },
  },
});

const wakeUp = trigger({
  triggerId: "trg_wake",
  name: "usage-reset-wake-up",
  sessionId: "ses_a",
  source: {
    kind: "Schedule",
    when: { kind: "Cron", expression: "0 7 * * *", timeZone: "UTC" },
    state: { kind: "Paused", pausedAt: "2026-12-12T14:20:00Z" },
    lastRun: { kind: "Ran", dueAt: "2026-12-12T07:00:00Z", firedAt: "2026-12-12T07:00:01Z" },
  },
});

let controlPlane: Server;
let root: Root;
const requests: string[] = [];

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    requests.push(`${request.method} ${path}`);
    if (path === "/v1/whoami") return reply(200, whoami);
    if (path === "/v1/personas" || path === "/v1/connectors" || path === "/v1/sessions") return reply(200, []);
    if (path === "/v1/events") return reply(200, { events: [], lastEventId: 0 });
    if (path === "/v1/triggers") return reply(200, [weekday, wakeUp]);
    if (path.startsWith("/v1/triggers/trg_weekday")) return reply(200, weekday);
    if (path.startsWith("/v1/triggers/trg_wake")) return reply(200, wakeUp);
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
  root.unmount();
  await new Promise((resolve) => setImmediate(resolve));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

const writesAndReads = (triggerId: string): string[] =>
  requests.filter((request) => request.includes(`/v1/triggers/${triggerId}`)).slice(-2);

const apiOrigin = () => `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;

test("a schedules-only list shows state, next run and last run without loading the event table's data", async () => {
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers");

  await screen.findByRole("link", { name: "weekday-wake-up" });
  const rowText = (name: string): string | null | undefined =>
    screen.getByRole("link", { name }).closest("tr")?.textContent;
  assert.match(
    rowText("weekday-wake-up") ?? "",
    /0 9 \* \* 1-5UTCArmed2026-12-14 09:00:00 \+00:002026-12-11 09:00:02 \+00:00New session on owner\/repo/,
  );
  assert.match(
    rowText("usage-reset-wake-up") ?? "",
    /0 7 \* \* \*UTCPausedNot scheduled2026-12-12 07:00:01 \+00:00Sends a turn to ses_a/,
  );
  assert.deepEqual(
    requests.filter((request) => /personas|connectors|sessions|events/.test(request)),
    [],
  );
  root.unmount();
});

test("pause and resume each read the trigger back after the write", async () => {
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/trg_weekday");
  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.match(status.textContent ?? "", /StateArmedNext run2026-12-14 09:00:00 \+00:00Last run2026-12-11 09:00:02/);
  fireEvent.click(screen.getByRole("button", { name: "Pause schedule" }));
  await waitFor(() =>
    assert.deepEqual(writesAndReads("trg_weekday"), [
      "POST /v1/triggers/trg_weekday/pause",
      "GET /v1/triggers/trg_weekday",
    ]),
  );
  await screen.findByText("No session started and no refused run yet.");
  root.unmount();

  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/trg_wake");
  fireEvent.click(await screen.findByRole("button", { name: "Resume schedule" }));
  await waitFor(() =>
    assert.deepEqual(writesAndReads("trg_wake"), ["POST /v1/triggers/trg_wake/resume", "GET /v1/triggers/trg_wake"]),
  );
  const sent = await screen.findByText("Turn sent");
  assert.match(sent.closest("tr")?.textContent ?? "", /2026-12-12 07:00:01 \+00:002026-12-12 07:00:00 \+00:00ses_a/);
});
