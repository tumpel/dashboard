import assert from "node:assert/strict";
import { createServer as createHttpServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { fireEvent, renderApp, screen, unregisterDom, waitFor } from "./app.ts";

let controlPlane: Server;
let apiOrigin = "";
let role = "Owner";
let starts: unknown[] = [];
let statusSets: unknown[] = [];

const FAILING = {
  prebuildConfigurationId: "pbc_a",
  repository: "https://github.com/acme/app",
  branch: "main",
  secretSetIds: [],
  automaticBuilds: true,
  rebuildOnBaseImageChange: true,
  status: {
    state: "Failing",
    reason: "ConfigInvalid",
    detail: "The devcontainer config names an image.",
    failedKey: { inputDigest: "e7".repeat(32), guestImageDigest: "4b".repeat(32) },
    failedBuilds: 3,
  },
  principalId: "prn_a",
  onboardedAt: "2026-12-02T10:14:00Z",
  createdAt: 1,
  updatedAt: 1,
};

const bodyOf = (request: IncomingMessage): Promise<unknown> =>
  new Promise((resolve) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
    });
    request.on("end", () => resolve(JSON.parse(body)));
  });

before(async () => {
  controlPlane = createHttpServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const refuse = (status: number, code: string, title: string) =>
      reply(status, { type: "about:blank", status, code, title, detail: `${title}.`, fix: "None." });
    if (url.pathname === "/v1/whoami") {
      return reply(200, {
        tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Free", createdAt: 1, updatedAt: 1 },
        principal: {
          principalId: "prn_a",
          tenantId: "tnt_a",
          email: "user@example.com",
          role,
          createdAt: 1,
          updatedAt: 1,
        },
      });
    }
    if (url.pathname === "/v1/personas") {
      return reply(200, {
        items: [
          {
            personaId: "prs_a",
            tenantId: "tnt_a",
            name: "Builder",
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
          },
        ],
        nextCursor: null,
      });
    }
    if (url.pathname === "/v1/prebuild-configurations") return reply(200, { items: [FAILING], nextCursor: null });
    if (url.pathname === "/v1/prebuild-configurations/pbc_a") return reply(200, FAILING);
    if (url.pathname === "/v1/prebuild-configurations/pbc_a/status") {
      statusSets.push(await bodyOf(request));
      return reply(200, FAILING);
    }
    if (url.pathname === "/v1/prebuild-settings") {
      return reply(200, { failureLimit: 10, keptBaseImages: 3, maxSecretSets: 100 });
    }
    if (url.pathname === "/v1/prebuilds") return reply(200, { items: [], nextCursor: null });
    if (url.pathname === "/v1/sessions" && request.method === "POST") {
      starts.push(await bodyOf(request));
      if (starts.length === 1) return refuse(409, "PrebuildFailing", "Prebuild failing");
      return refuse(503, "NoHostAvailable", "No host available");
    }
    refuse(404, "NotFound", "Not found");
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  apiOrigin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise((resolve) => setImmediate(resolve));
  controlPlane.closeAllConnections();
  await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  await unregisterDom();
});

test("a start refused because the prebuild is failing starts again without the prebuild in one step", async () => {
  starts = [];
  const root = renderApp(
    apiOrigin,
    "/t/tnt_a/sessions/new?source=prompt&persona=prs_a&repo=acme/app&model=claude-sonnet-5-5&prompt=Fix%20the%20config",
  );

  const start = await screen.findByRole<HTMLButtonElement>("button", { name: "Start session" });
  await waitFor(() => assert.equal(start.disabled, false));
  fireEvent.click(start);
  await screen.findByText("Prebuild failing");
  fireEvent.click(screen.getByRole("button", { name: "Start without prebuild" }));

  await waitFor(() =>
    assert.deepEqual(starts, [
      {
        personaId: "prs_a",
        repository: "https://github.com/acme/app",
        model: "claude-sonnet-5-5",
        prompt: "Fix the config",
      },
      {
        personaId: "prs_a",
        repository: "https://github.com/acme/app",
        model: "claude-sonnet-5-5",
        prompt: "Fix the config",
        noPrebuild: true,
      },
    ]),
  );
  root.unmount();
});

test("a Member cannot change a prebuild's status", async () => {
  role = "Member";
  statusSets = [];
  const root = renderApp(apiOrigin, "/t/tnt_a/prebuilds/pbc_a");

  await screen.findByText("Only an Owner changes the status.");
  assert.equal(screen.getByRole<HTMLButtonElement>("button", { name: "Set Active" }).disabled, true);
  assert.equal(screen.getByRole<HTMLButtonElement>("button", { name: "Set Inactive" }).disabled, true);
  assert.deepEqual(statusSets, []);
  root.unmount();
});

test("an Owner who sets a failing prebuild Active sends Active", async () => {
  role = "Owner";
  statusSets = [];
  const root = renderApp(apiOrigin, "/t/tnt_a/prebuilds/pbc_a");

  const active = await screen.findByRole<HTMLButtonElement>("button", { name: "Set Active" });
  await waitFor(() => assert.equal(active.disabled, false));
  fireEvent.click(active);

  await waitFor(() => assert.deepEqual(statusSets, [{ status: "Active" }]));
  root.unmount();
});
