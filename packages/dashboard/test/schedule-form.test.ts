import assert from "node:assert/strict";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Root } from "react-dom/client";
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

let controlPlane: Server;
let root: Root | undefined;
const creates: Record<string, unknown>[] = [];
let stored: Record<string, unknown> | undefined;

before(async () => {
  controlPlane = createHttpServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (request.method === "POST" && path === "/v1/triggers") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        const created = JSON.parse(body);
        creates.push(created);
        stored = {
          ...created,
          triggerId: "trg_new",
          tenantId: "tnt_a",
          principalId: "prn_a",
          createdAt: 2,
          updatedAt: 2,
          source: {
            ...created.source,
            state: { kind: "Armed", nextRunAt: "2026-12-14T08:00:00Z" },
            lastRun: { kind: "Never" },
          },
        };
        reply(200, stored);
      });
      return;
    }
    if (path === "/v1/whoami") return reply(200, whoami);
    if (path === "/v1/personas") return reply(200, [persona]);
    if (path === "/v1/connectors") return reply(200, []);
    if (path === "/v1/sessions") return reply(200, [session]);
    if (path === "/v1/github-connection/repositories") return reply(200, [repository]);
    if (path === "/v1/triggers") return reply(200, stored === undefined ? [] : [stored]);
    if (path === "/v1/triggers/trg_new") return reply(200, stored);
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

test("a cron schedule created in the form reads back the same through the API", async () => {
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/triggers/new");

  const name = await screen.findByLabelText<HTMLInputElement>("Name", undefined, { timeout: 60_000 });
  await waitFor(() => assert.equal(name.disabled, false));
  fireEvent.change(name, { target: { value: "weekday-wake-up" } });
  fireEvent.change(screen.getByLabelText("Source"), { target: { value: "Schedule" } });
  assert.equal(screen.getByLabelText<HTMLInputElement>("Name").value, "weekday-wake-up");
  fireEvent.change(screen.getByLabelText("Cron expression"), { target: { value: "0 9 * * 1-5" } });
  fireEvent.change(screen.getByLabelText("Time zone"), { target: { value: "Europe/Amsterdam" } });
  const preview = screen.getByRole("region", { name: "Schedule preview" });
  assert.match(preview.textContent ?? "", /^At 09:00, Monday through FridayNext runs in Europe\/Amsterdam/);
  assert.equal(preview.querySelectorAll("li").length, 3);
  assert.ok([...preview.querySelectorAll("time")].every((run) => run.textContent?.endsWith("09:00")));

  fireEvent.click(screen.getByLabelText("Repository"));
  fireEvent.click(await screen.findByRole("option", { name: /owner\/repo/ }, { timeout: 10_000 }));
  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "claude-opus-5-5" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Restart the stalled sessions." } });
  fireEvent.click(screen.getByRole("button", { name: "Create schedule" }));

  const status = await screen.findByRole("region", { name: "Schedule status" }, { timeout: 10_000 });
  assert.deepEqual(creates, [
    {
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
  ]);
  assert.match(
    status.textContent ?? "",
    /Schedule0 9 \* \* 1-5 · Europe\/AmsterdamTargetNew session on owner\/repoPersona and modelReviewer · claude-opus-5-5PromptRestart the stalled sessions\./,
  );
});

test("a one-off wake-up sends the session's own persona and model", async () => {
  root?.unmount();
  creates.length = 0;
  const apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  root = renderApp(apiOrigin, "/t/tnt_a/triggers/new");

  const source = await screen.findByLabelText<HTMLSelectElement>("Source", undefined, { timeout: 10_000 });
  await waitFor(() => assert.equal(source.disabled, false));
  fireEvent.change(source, { target: { value: "Schedule" } });
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "usage-reset-wake-up" } });
  fireEvent.click(screen.getByRole("button", { name: "Once" }));
  fireEvent.change(await screen.findByLabelText("Date and time"), { target: { value: "2026-12-13T07:00" } });
  fireEvent.change(screen.getByLabelText("Target"), { target: { value: "Session" } });
  const wake = await screen.findByLabelText<HTMLSelectElement>("Session to wake");
  await waitFor(() => assert.equal(wake.value, "ses_a"));
  assert.equal(screen.queryByLabelText("Model"), null);
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Your usage limit has reset." } });
  fireEvent.click(screen.getByRole("button", { name: "Create schedule" }));

  const status = await screen.findByRole("region", { name: "Schedule status" }, { timeout: 10_000 });
  assert.deepEqual(creates, [
    {
      name: "usage-reset-wake-up",
      source: { kind: "Schedule", when: { kind: "At", at: new Date("2026-12-13T07:00").toISOString() } },
      sessionId: "ses_a",
      personaId: "prs_b",
      model: "claude-sonnet-5-5",
      prompt: "Your usage limit has reset.",
    },
  ]);
  assert.match(status.textContent ?? "", /TargetSends a turn to ses_a/);
  await screen.findByText("No run yet. A run appears here at the next run time.", undefined, { timeout: 10_000 });
});
