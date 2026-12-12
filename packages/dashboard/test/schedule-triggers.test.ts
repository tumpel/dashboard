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

const ARMED = { kind: "Armed", nextRunAt: "2026-12-14T09:00:00Z" };
const PAUSED = { kind: "Paused", pausedAt: "2026-12-12T14:20:00Z" };

let weekdayState: Record<string, string> = ARMED;
const weekday = () =>
  trigger({
    triggerId: "trg_weekday",
    name: "weekday-wake-up",
    source: {
      kind: "Schedule",
      when: { kind: "Cron", expression: "0 9 * * 1-5", timeZone: "UTC" },
      repository: "https://github.com/owner/repo",
      state: weekdayState,
      lastRun: { kind: "Ran", dueAt: "2026-12-11T09:00:00Z", firedAt: "2026-12-11T09:00:02Z" },
    },
  });

const wakeUp = trigger({
  triggerId: "trg_once",
  name: "usage-reset-wake-up",
  sessionId: "ses_a",
  source: {
    kind: "Schedule",
    when: { kind: "At", at: "2026-12-13T07:00:00Z" },
    state: PAUSED,
    lastRun: { kind: "Never" },
  },
});

let controlPlane: Server;
let root: Root;
const toggles: string[] = [];

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (request.method === "POST" && path === "/v1/triggers/trg_weekday/pause") {
      toggles.push("pause");
      weekdayState = PAUSED;
      return reply(200, weekday());
    }
    if (request.method === "POST" && path === "/v1/triggers/trg_weekday/resume") {
      toggles.push("resume");
      weekdayState = ARMED;
      return reply(200, weekday());
    }
    if (path === "/v1/whoami") return reply(200, whoami);
    if (path === "/v1/personas" || path === "/v1/connectors" || path === "/v1/sessions") return reply(200, []);
    if (path === "/v1/triggers") return reply(200, [weekday(), wakeUp]);
    if (path === "/v1/triggers/trg_weekday") return reply(200, weekday());
    if (path === "/v1/events") return reply(200, { events: [], lastEventId: 0 });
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

test("the trigger list shows each schedule's state, next run and last run, and the detail pauses and resumes", async () => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/triggers");

  const weekdayLink = await screen.findByRole("link", { name: "weekday-wake-up" }, { timeout: 60_000 });
  const rowText = (name: string): string | null | undefined =>
    screen.getByRole("link", { name }).closest("tr")?.textContent;
  assert.match(
    rowText("weekday-wake-up") ?? "",
    /0 9 \* \* 1-5UTCArmed2026-12-14 09:00:00 \+00:002026-12-11 09:00:02 \+00:00New session on owner\/repo/,
  );
  assert.match(
    rowText("usage-reset-wake-up") ?? "",
    /Once at 2026-12-13 07:00:00 \+00:00PausedNot scheduledNeverSends a turn to ses_a/,
  );

  fireEvent.click(weekdayLink);
  const status = await screen.findByRole("region", { name: "Schedule status" }, { timeout: 10_000 });
  assert.match(status.textContent ?? "", /StateArmedNext run2026-12-14 09:00:00 \+00:00Last run2026-12-11 09:00:02/);

  fireEvent.click(screen.getByRole("button", { name: "Pause schedule" }));
  await screen.findByRole("button", { name: "Resume schedule" }, { timeout: 10_000 });
  assert.match(status.textContent ?? "", /StatePausedNext runNot scheduled/);

  fireEvent.click(screen.getByRole("button", { name: "Resume schedule" }));
  await screen.findByRole("button", { name: "Pause schedule" }, { timeout: 10_000 });
  await waitFor(() => assert.match(status.textContent ?? "", /StateArmedNext run2026-12-14 09:00:00/));
  assert.deepEqual(toggles, ["pause", "resume"]);
});
