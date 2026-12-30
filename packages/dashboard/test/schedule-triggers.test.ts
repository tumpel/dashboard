import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom } from "./app.ts";
import { page, withoutPrompt } from "./page.ts";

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
  endpoint: "https://api.example.com",
  caller: { kind: "Person", principalId: "prn_a" },
};

const weekday = (state: Record<string, string>) => ({
  triggerId: "trg_weekday",
  tenantId: "tnt_a",
  name: "weekday-wake-up",
  personaId: "prs_a",
  model: "claude-opus-5-5",
  principalId: "prn_a",
  prompt: "Restart the sessions whose limit has reset.",
  createdAt: 1,
  updatedAt: 1,
  source: {
    kind: "Schedule",
    when: { kind: "Cron", expression: "0 9 * * 1-5", timeZone: "UTC" },
    repository: "https://github.com/owner/repo",
    state,
    lastRun: { kind: "Ran", dueAt: "2026-12-11T09:00:00Z", firedAt: "2026-12-11T09:00:02Z" },
  },
});

const ARMED = weekday({ kind: "Armed", nextRunAt: "2026-12-14T09:00:00Z" });
const PAUSED = weekday({ kind: "Paused", pausedAt: "2026-12-13T08:00:00Z" });
const RESUMED = weekday({ kind: "Armed", nextRunAt: "2026-12-15T09:00:00Z" });

const wakeUp = {
  ...ARMED,
  triggerId: "trg_wake",
  name: "usage-reset-wake-up",
  sessionId: "ses_a",
  source: {
    kind: "Schedule",
    when: { kind: "Cron", expression: "0 7 * * *", timeZone: "UTC" },
    state: { kind: "Armed", nextRunAt: "2026-12-13T07:00:00Z" },
    lastRun: { kind: "Ran", dueAt: "2026-12-12T07:00:00Z", firedAt: "2026-12-12T07:00:01Z" },
  },
};

const session = {
  sessionId: "ses_a",
  tenantId: "tnt_a",
  boxId: "box_a",
  title: "Wake the stalled sessions",
  principalId: "prn_a",
  hostId: "hst_a",
  personaId: "prs_a",
  repository: "https://github.com/owner/repo",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  state: "Idle",
  lastTurnId: "trn_a",
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-01T12:00:00Z",
  lastTurn: {
    turnId: "trn_a",
    tenantId: "tnt_a",
    sessionId: "ses_a",
    boxId: "box_a",
    prompt: "Restart the stalled sessions.",
    state: "Completed",
    lineCount: 0,
    createdAt: 1,
    updatedAt: 1,
  },
  boxRetention: "Auto",
  boxMemoryMib: 4096,
  createdAt: 1,
  updatedAt: 1,
};

const refusedWakeUp = {
  event: "TriggerStartRefused",
  eventId: 7,
  tenantId: "tnt_a",
  createdAt: Date.parse("2026-12-12T07:00:01Z"),
  triggerId: "trg_wake",
  deliveryId: "2026-12-12T07:00:00Z",
  refusal: { code: "CredentialExpired", detail: "The persona's subscription token expired." },
};

let controlPlane: Server;
let root: Root;
const requests: string[] = [];
let responses: Record<string, unknown[]> = {};

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const url = new URL(request.url ?? "/", "http://localhost");
    const route = `${request.method} ${url.pathname}`;
    requests.push(route);
    if (url.pathname === "/v1/whoami") return reply(200, whoami);
    if (["/v1/personas", "/v1/connectors", "/v1/sessions"].includes(url.pathname)) return reply(200, page([]));
    if (url.pathname === "/v1/events") {
      const events = url.searchParams.get("afterEventId") === "0" ? [refusedWakeUp] : [];
      return reply(200, { events, lastEventId: 7 });
    }
    if (route === "GET /v1/triggers") return reply(200, page([ARMED, wakeUp].map(withoutPrompt)));
    if (route === "GET /v1/triggers/trg_wake") return reply(200, wakeUp);
    if (route === "GET /v1/sessions/ses_a") return reply(200, session);
    const next = responses[route]?.shift();
    if (next !== undefined) return reply(200, next);
    reply(500, {
      type: "about:blank",
      title: "Unexpected request",
      status: 500,
      code: "Unexpected",
      detail: `No response is scripted for ${route}.`,
      fix: "Script the response in the test.",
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

const apiOrigin = () => `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;

test("a schedules-only list shows next run and last run without loading the data of event triggers", async () => {
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers");

  assert.equal((await screen.findAllByText("Deleted persona")).length, 2);
  await screen.findByRole("link", { name: "Wake the stalled sessions" });
  const rowText = (name: string): string | null | undefined =>
    screen.getByRole("link", { name }).closest("tr")?.textContent;
  assert.match(
    rowText("weekday-wake-up") ?? "",
    /0 9 \* \* 1-5UTCDeleted personaNew session on owner\/repo2026-12-14 09:002026-12-11 09:00/,
  );
  assert.match(
    rowText("usage-reset-wake-up") ?? "",
    /0 7 \* \* \*UTCDeleted personaSends a turn to Wake the stalled sessions2026-12-13 07:002026-12-12 07:00/,
  );
  assert.deepEqual(
    requests.filter((request) => /connectors|sessions|events/.test(request)),
    ["GET /v1/sessions/ses_a"],
  );
  root.unmount();
});

test("pause then resume render the state and next run of each fresh read", async () => {
  responses = {
    "GET /v1/triggers/trg_weekday": [ARMED, PAUSED, RESUMED],
    "POST /v1/triggers/trg_weekday/pause": [PAUSED],
    "POST /v1/triggers/trg_weekday/resume": [RESUMED],
  };
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/trg_weekday");
  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.match(status.textContent ?? "", /StateArmedNext run2026-12-14 09:00:00 \+00:00/);

  fireEvent.click(screen.getByRole("button", { name: "Pause schedule" }));
  fireEvent.click(await screen.findByRole("button", { name: "Resume schedule" }));
  assert.match(status.textContent ?? "", /StatePausedNext runNot scheduled/);

  await screen.findByRole("button", { name: "Pause schedule" });
  assert.match(status.textContent ?? "", /StateArmedNext run2026-12-15 09:00:00 \+00:00/);
  assert.deepEqual(responses, {
    "GET /v1/triggers/trg_weekday": [],
    "POST /v1/triggers/trg_weekday/pause": [],
    "POST /v1/triggers/trg_weekday/resume": [],
  });
  root.unmount();
});

test("a refused latest delivery of a wake-up shows once, as refused", async () => {
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/trg_wake");
  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.match(status.textContent ?? "", /Last run2026-12-12 07:00:01 \+00:00/);

  const refused = await screen.findByText("Refused");
  assert.match(
    refused.closest("tr")?.textContent ?? "",
    /2026-12-12 07:00:01 \+00:002026-12-12 07:00:00 \+00:00NoneRefusedThe persona's subscription token expired\./,
  );
  assert.equal(screen.getAllByRole("row").length, 2);
});
