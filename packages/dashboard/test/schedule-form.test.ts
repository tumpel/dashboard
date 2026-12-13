import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
import { offsetIsosOf } from "../src/fleet.ts";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";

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

const created = schedule({
  triggerId: "trg_new",
  name: "weekday-wake-up",
  source: {
    kind: "Schedule",
    when: { kind: "Cron", expression: "0 9 * * 1-5", timeZone: "Europe/Amsterdam" },
    repository: "https://github.com/owner/repo",
    state: { kind: "Armed", nextRunAt: "2026-12-14T08:00:00Z" },
    lastRun: { kind: "Never" },
  },
});

const once = schedule({
  triggerId: "trg_once",
  name: "release-check",
  source: {
    kind: "Schedule",
    when: { kind: "At", at: "2026-12-20T07:00:30Z" },
    repository: "https://github.com/owner/repo",
    state: { kind: "Paused", pausedAt: "2026-12-13T08:00:00Z" },
    lastRun: { kind: "Never" },
  },
});

let controlPlane: Server;
let root: Root | undefined;
const writes: { route: string; body: unknown }[] = [];

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    const route = `${request.method} ${path}`;
    if (route === "POST /v1/triggers" || route === "PATCH /v1/triggers/trg_once") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        writes.push({ route, body: JSON.parse(body) });
        reply(200, route === "POST /v1/triggers" ? created : once);
      });
      return;
    }
    if (path === "/v1/whoami") return reply(200, whoami);
    if (path === "/v1/personas") return reply(200, [persona]);
    if (path === "/v1/connectors") return reply(200, []);
    if (path === "/v1/sessions") return reply(200, [session]);
    if (path === "/v1/github-connection/repositories") return reply(200, [repository]);
    if (path === "/v1/triggers") return reply(200, [created, once]);
    if (path === "/v1/triggers/trg_new") return reply(200, created);
    if (path === "/v1/triggers/trg_once") return reply(200, once);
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
  root?.unmount();
  await new Promise((resolve) => setImmediate(resolve));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

const apiOrigin = () => `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;

test("switching to a schedule keeps the draft, and the form sends a cron schedule", async () => {
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/new");

  const name = await screen.findByLabelText<HTMLInputElement>("Name");
  await waitFor(() => assert.equal(name.disabled, false));
  fireEvent.change(name, { target: { value: "weekday-wake-up" } });
  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "claude-opus-5-5" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Restart the stalled sessions." } });
  fireEvent.change(screen.getByLabelText("Source"), { target: { value: "Schedule" } });
  fireEvent.change(await screen.findByLabelText("Cron expression"), { target: { value: "0 9 * * 1-5" } });
  assert.equal(name.value, "weekday-wake-up");
  assert.equal(screen.getByLabelText<HTMLInputElement>("Model").value, "claude-opus-5-5");
  assert.equal(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value, "Restart the stalled sessions.");

  fireEvent.change(screen.getByLabelText("Time zone"), { target: { value: "Europe/Amsterdam" } });
  const preview = await screen.findByRole("region", { name: "Schedule preview" });
  await waitFor(() => assert.match(preview.textContent ?? "", /Next runs in Europe\/Amsterdam/));
  assert.match(preview.textContent ?? "", /^At 09:00, Monday through Friday/);
  assert.equal(preview.querySelectorAll("li").length, 3);
  assert.ok([...preview.querySelectorAll("time")].every((run) => run.textContent?.endsWith("09:00")));

  fireEvent.click(screen.getByLabelText("Repository"));
  fireEvent.click(await screen.findByRole("option", { name: /owner\/repo/ }));
  const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create" });
  await waitFor(() => assert.equal(create.disabled, false));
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
      },
    },
  ]);
  assert.match(
    status.textContent ?? "",
    /StateArmed.*Schedule0 9 \* \* 1-5 · Europe\/AmsterdamTargetNew session on owner\/repo/,
  );
  await screen.findByText("No session started and no refused run yet.");
});

test("a one-off wake-up sends the session's own persona and model", async () => {
  root?.unmount();
  writes.length = 0;
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/new");

  const source = await screen.findByLabelText<HTMLSelectElement>("Source");
  await waitFor(() => assert.equal(source.disabled, false));
  fireEvent.change(source, { target: { value: "Schedule" } });
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "usage-reset-wake-up" } });
  fireEvent.click(screen.getByRole("button", { name: "Once" }));
  fireEvent.change(await screen.findByLabelText("Date and time"), { target: { value: "2026-12-13T07:00" } });
  fireEvent.change(screen.getByLabelText("Target"), { target: { value: "Session" } });
  await screen.findByRole("option", { name: /ses_a/ });
  fireEvent.change(screen.getByLabelText("Session to wake"), { target: { value: "ses_a" } });
  assert.equal(screen.queryByLabelText("Model"), null);
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Your usage limit has reset." } });
  const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create" });
  await waitFor(() => assert.equal(create.disabled, false));
  fireEvent.click(create);

  await screen.findByRole("region", { name: "Schedule status" });
  assert.deepEqual(writes, [
    {
      route: "POST /v1/triggers",
      body: {
        name: "usage-reset-wake-up",
        source: { kind: "Schedule", when: { kind: "At", at: offsetIsosOf("2026-12-13T07:00")[0] } },
        sessionId: "ses_a",
        personaId: "prs_b",
        model: "claude-sonnet-5-5",
        prompt: "Your usage limit has reset.",
      },
    },
  ]);
  await screen.findByText("No session started and no refused run yet.");
});

test("editing only the prompt of a one-off schedule leaves its time and pause alone", async () => {
  root?.unmount();
  writes.length = 0;
  root = renderApp(apiOrigin(), "/t/tnt_a/triggers/trg_once/edit");

  const prompt = await screen.findByLabelText<HTMLTextAreaElement>("Prompt");
  await waitFor(() => assert.equal(prompt.disabled, false));
  fireEvent.change(prompt, { target: { value: "Check the release once more." } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await screen.findByRole("region", { name: "Schedule status" });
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
  await screen.findByText("No session started and no refused run yet.");
});
