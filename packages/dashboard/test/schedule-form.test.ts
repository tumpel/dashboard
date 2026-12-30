import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";
import { page } from "./page.ts";

process.env.TZ = "Europe/Amsterdam";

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

const persona = {
  personaId: "prs_a",
  tenantId: "tnt_a",
  name: "Reviewer",
  harness: "ClaudeCode",
  secretSetId: "sst_a",
  secretSetIds: ["sst_a"],
  connectorIds: [],
  toolIds: [],
  boxRetention: "Auto",
  sessionLifecycle: {},
  resolvedSessionLifecycle: { idleSeconds: 300, suspendedSeconds: 300, stoppedSeconds: 300 },
  tumpelMcp: false,
  files: [],
  createdAt: 1,
  updatedAt: 1,
};

const session = {
  sessionId: "ses_a",
  name: "wise owl",
  tenantId: "tnt_a",
  principalId: "prn_a",
  hostId: "hst_a",
  boxId: "box_a",
  personaId: "prs_b",
  repository: "https://github.com/owner/repo",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  model: "claude-sonnet-5-5",
  state: "Running",
  lastTurnId: "trn_a",
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-01T12:00:00Z",
  lastTurn: {
    turnId: "trn_a",
    tenantId: "tnt_a",
    sessionId: "ses_a",
    boxId: "box_a",
    prompt: "Fix the bug.",
    state: "Completed",
    lineCount: 1,
    createdAt: 1,
    updatedAt: 2,
  },
  boxRetention: "Auto",
  boxMemoryMib: 4096,
  createdAt: 1,
  updatedAt: 1,
};

const repository = {
  owner: "owner",
  name: "repo",
  defaultBranch: "main",
  private: false,
  htmlUrl: "https://github.com/owner/repo",
};

const schedule = (fields: Record<string, unknown>) => ({
  tenantId: "tnt_a",
  personaId: "prs_a",
  model: "claude-opus-5-5",
  principalId: "prn_a",
  prompt: "Restart the stalled sessions.",
  createdAt: 2,
  updatedAt: 2,
  ...fields,
});

const ARMED = { kind: "Armed", nextRunAt: "2026-12-14T08:00:00Z" };
const PAUSED = { kind: "Paused", pausedAt: "2026-12-13T08:00:00Z" };
const NEVER = { kind: "Never" };
const REPOSITORY = "https://github.com/owner/repo";

let controlPlane: Server;
let root: Root | undefined;
const writes: { route: string; body: unknown }[] = [];
let fixtures: Record<string, unknown> = {};

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    const route = `${request.method} ${path}`;
    if (request.method === "POST" || request.method === "PATCH") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        writes.push({ route, body: JSON.parse(body) });
        reply(200, fixtures[route]);
      });
      return;
    }
    if (path === "/v1/whoami") return reply(200, whoami);
    if (path === "/v1/personas") return reply(200, page([persona]));
    if (path === "/v1/connectors") return reply(200, page([]));
    if (path === "/v1/sessions") return reply(200, page([session]));
    if (path === "/v1/sessions/ses_a") return reply(200, session);
    if (path === "/v1/github-connection/repositories") return reply(200, page([repository]));
    if (path === "/v1/events") return reply(200, { events: [], lastEventId: 0 });
    if (fixtures[route] !== undefined) return reply(200, fixtures[route]);
    reply(404, {
      type: "about:blank",
      title: "Not found",
      status: 404,
      code: "NotFound",
      detail: `No fixture for ${route}.`,
      fix: "None.",
    });
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
});

after(async () => {
  root?.unmount();
  await new Promise((resolve) => setImmediate(resolve));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

const apiOrigin = () => `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;

const start = (path: string, scenario: Record<string, unknown>) => {
  root?.unmount();
  writes.length = 0;
  fixtures = scenario;
  root = renderApp(apiOrigin(), path);
};

const enabled = async (element: HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) =>
  waitFor(() => assert.equal(element.disabled, false));

const weekday = schedule({
  triggerId: "trg_weekday",
  name: "weekday-wake-up",
  source: {
    kind: "Schedule",
    when: { kind: "Cron", expression: "0 9 * * 1-5", timeZone: "Europe/Amsterdam" },
    repository: REPOSITORY,
    state: ARMED,
    lastRun: NEVER,
  },
});

test("switching to a schedule keeps the draft, and the form sends a cron schedule", async () => {
  start("/t/tnt_a/triggers/new", { "POST /v1/triggers": weekday, "GET /v1/triggers/trg_weekday": weekday });

  const name = await screen.findByLabelText<HTMLInputElement>("Name");
  await enabled(name);
  fireEvent.change(name, { target: { value: "weekday-wake-up" } });
  fireEvent.change(screen.getByLabelText("Model (optional)"), { target: { value: "claude-opus-5-5" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Restart the stalled sessions." } });
  fireEvent.change(screen.getByLabelText("Source"), { target: { value: "Schedule" } });
  fireEvent.change(await screen.findByLabelText("Cron expression"), { target: { value: "0 9 * * 1-5" } });
  assert.equal(name.value, "weekday-wake-up");
  assert.equal(screen.getByLabelText<HTMLInputElement>("Model (optional)").value, "claude-opus-5-5");
  assert.equal(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value, "Restart the stalled sessions.");

  fireEvent.change(screen.getByLabelText("Time zone"), { target: { value: "Europe/Amsterdam" } });
  const preview = await screen.findByRole("region", { name: "Schedule preview" });
  await waitFor(() => assert.match(preview.textContent ?? "", /Next runs in Europe\/Amsterdam/));
  assert.match(preview.textContent ?? "", /^At 09:00, Monday through Friday/);
  assert.equal(preview.querySelectorAll("li").length, 3);
  assert.ok([...preview.querySelectorAll("time")].every((run) => run.textContent?.endsWith("09:00")));

  fireEvent.click(screen.getByLabelText("Repository"));
  fireEvent.click(await screen.findByRole("option", { name: /owner\/repo/ }));
  const title = screen.getByLabelText("Session title (optional)");
  fireEvent.change(title, { target: { value: "Wake {{sender.login}}" } });
  await screen.findByText("Create needs a session title without {{fields}}.");
  fireEvent.change(title, { target: { value: "Wake the stalled sessions" } });
  const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create" });
  await enabled(create);
  fireEvent.click(create);

  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.deepEqual(writes, [
    {
      route: "POST /v1/triggers",
      body: {
        name: "weekday-wake-up",
        source: {
          kind: "Schedule",
          when: { kind: "Cron", expression: "0 9 * * 1-5", timeZone: "Europe/Amsterdam" },
          repository: "https://github.com/owner/repo",
        },
        personaId: "prs_a",
        model: "claude-opus-5-5",
        prompt: "Restart the stalled sessions.",
        sessionTitle: "Wake the stalled sessions",
      },
    },
  ]);
  assert.match(
    status.textContent ?? "",
    /StateArmed.*Schedule0 9 \* \* 1-5 · Europe\/AmsterdamTargetNew session on owner\/repo/,
  );
  await screen.findByText("No session started and no refused run yet.");
});

const wakeUp = schedule({
  triggerId: "trg_wake",
  name: "usage-reset-wake-up",
  sessionId: "ses_a",
  personaId: "prs_b",
  model: "claude-sonnet-5-5",
  prompt: "Your usage limit has reset.",
  source: {
    kind: "Schedule",
    when: { kind: "At", at: "2026-10-25T02:30:00+01:00" },
    state: { kind: "Armed", nextRunAt: "2026-10-25T01:30:00Z" },
    lastRun: NEVER,
  },
});

test("a one-off wake-up at a repeated local time asks for the offset and sends the session's persona and model", async () => {
  start("/t/tnt_a/triggers/new", { "POST /v1/triggers": wakeUp, "GET /v1/triggers/trg_wake": wakeUp });

  const source = await screen.findByLabelText<HTMLSelectElement>("Source");
  await enabled(source);
  fireEvent.change(source, { target: { value: "Schedule" } });
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "usage-reset-wake-up" } });
  fireEvent.click(screen.getByRole("button", { name: "Once" }));
  fireEvent.change(await screen.findByLabelText("Date and time"), { target: { value: "2026-10-25T02:30" } });
  fireEvent.change(screen.getByLabelText("Target"), { target: { value: "Session" } });
  await screen.findByRole("option", { name: /ses_a/ });
  assert.equal(screen.queryByLabelText("Session title (optional)"), null);
  fireEvent.change(screen.getByLabelText("Session to wake"), { target: { value: "ses_a" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Your usage limit has reset." } });
  const offset = await screen.findByLabelText<HTMLSelectElement>("Offset");
  assert.deepEqual(
    [...offset.options].map((option) => option.textContent),
    ["Pick one", "2026-10-25 02:30:00 +02:00", "2026-10-25 02:30:00 +01:00"],
  );
  const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create" });
  assert.equal(create.disabled, true);
  fireEvent.change(offset, { target: { value: "1" } });
  await enabled(create);
  fireEvent.click(create);

  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.deepEqual(writes, [
    {
      route: "POST /v1/triggers",
      body: {
        name: "usage-reset-wake-up",
        source: { kind: "Schedule", when: { kind: "At", at: "2026-10-25T02:30:00+01:00" } },
        sessionId: "ses_a",
        personaId: "prs_b",
        model: "claude-sonnet-5-5",
        prompt: "Your usage limit has reset.",
      },
    },
  ]);
  await screen.findByRole("link", { name: "wise owl" });
  assert.match(status.textContent ?? "", /TargetSends a turn to wise owl.*model follows the session/);
  await screen.findByText("No refused run yet.");
});

const repeated = (prompt: string, at: string) =>
  schedule({
    triggerId: "trg_once",
    name: "release-check",
    prompt,
    source: { kind: "Schedule", when: { kind: "At", at }, repository: REPOSITORY, state: PAUSED, lastRun: NEVER },
  });

test("a prompt-only edit of a paused one-off schedule sends no source, and an offset-only edit does", async () => {
  const stored = repeated("Check the release.", "2026-10-25T01:30:30Z");
  const edited = repeated("Check the release once more.", "2026-10-25T01:30:30Z");
  start("/t/tnt_a/triggers/trg_once/edit", {
    "GET /v1/triggers/trg_once": stored,
    "PATCH /v1/triggers/trg_once": edited,
  });

  const offset = await screen.findByLabelText<HTMLSelectElement>("Offset");
  assert.equal(offset.selectedOptions[0]?.textContent, "2026-10-25 02:30:00 +01:00");
  const prompt = screen.getByLabelText<HTMLTextAreaElement>("Prompt");
  await enabled(prompt);
  fireEvent.change(prompt, { target: { value: "Check the release once more." } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.deepEqual(writes, [
    {
      route: "PATCH /v1/triggers/trg_once",
      body: {
        name: "release-check",
        personaId: "prs_a",
        model: "claude-opus-5-5",
        prompt: "Check the release once more.",
      },
    },
  ]);
  assert.match(status.textContent ?? "", /StatePaused.*PromptCheck the release once more\./);
  await screen.findByText("No session started and no refused run yet.");

  const moved = repeated("Check the release.", "2026-10-25T00:30:00Z");
  start("/t/tnt_a/triggers/trg_once/edit", {
    "GET /v1/triggers/trg_once": stored,
    "PATCH /v1/triggers/trg_once": moved,
  });
  const earlier = await screen.findByLabelText<HTMLSelectElement>("Offset");
  await enabled(earlier);
  fireEvent.change(earlier, { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await screen.findByRole("region", { name: "Schedule status" });
  assert.deepEqual(writes, [
    {
      route: "PATCH /v1/triggers/trg_once",
      body: {
        name: "release-check",
        source: { kind: "Schedule", when: { kind: "At", at: "2026-10-25T02:30:00+02:00" }, repository: REPOSITORY },
        personaId: "prs_a",
        model: "claude-opus-5-5",
        prompt: "Check the release.",
      },
    },
  ]);
  await screen.findByText("No session started and no refused run yet.");
});

test("a prompt-only edit of a paused cron stored with surrounding spaces sends no source", async () => {
  const cron = (prompt: string) =>
    schedule({
      triggerId: "trg_cron",
      name: "nightly-check",
      prompt,
      source: {
        kind: "Schedule",
        when: { kind: "Cron", expression: " 0 2 * * * ", timeZone: "Europe/Amsterdam" },
        repository: REPOSITORY,
        state: PAUSED,
        lastRun: NEVER,
      },
    });
  start("/t/tnt_a/triggers/trg_cron/edit", {
    "GET /v1/triggers/trg_cron": cron("Check the nightly build."),
    "PATCH /v1/triggers/trg_cron": cron("Check the nightly build twice."),
  });

  const prompt = await screen.findByLabelText<HTMLTextAreaElement>("Prompt");
  await enabled(prompt);
  fireEvent.change(prompt, { target: { value: "Check the nightly build twice." } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.deepEqual(writes, [
    {
      route: "PATCH /v1/triggers/trg_cron",
      body: {
        name: "nightly-check",
        personaId: "prs_a",
        model: "claude-opus-5-5",
        prompt: "Check the nightly build twice.",
      },
    },
  ]);
  assert.match(status.textContent ?? "", /StatePaused.*PromptCheck the nightly build twice\./);
  await screen.findByText("No session started and no refused run yet.");
});

test("a trigger that names a model keeps asking for one, and a trigger without one saves without it", async () => {
  const following = { ...repeated("Check the release.", "2026-10-25T01:30:30Z"), model: undefined };
  start("/t/tnt_a/triggers/trg_once/edit", {
    "GET /v1/triggers/trg_once": repeated("Check the release.", "2026-10-25T01:30:30Z"),
  });
  const named = await screen.findByLabelText<HTMLInputElement>("Model");
  await enabled(named);
  fireEvent.change(named, { target: { value: " " } });
  await screen.findByText("Save needs a model.");
  assert.equal(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled, true);

  start("/t/tnt_a/triggers/trg_once/edit", {
    "GET /v1/triggers/trg_once": following,
    "PATCH /v1/triggers/trg_once": following,
  });
  await enabled(await screen.findByLabelText<HTMLInputElement>("Model (optional)"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  const status = await screen.findByRole("region", { name: "Schedule status" });
  assert.deepEqual(writes, [
    {
      route: "PATCH /v1/triggers/trg_once",
      body: { name: "release-check", personaId: "prs_a", prompt: "Check the release." },
    },
  ]);
  assert.match(status.textContent ?? "", /Reviewer · model follows the persona/);
});
