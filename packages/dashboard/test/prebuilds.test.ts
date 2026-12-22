import assert from "node:assert/strict";
import { createServer as createHttpServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { after, type TestContext, test } from "node:test";
import { createHttpApi } from "../src/api/http.ts";
import { fireEvent, renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";
import { page } from "./page.ts";

interface Reply {
  status: number;
  body: unknown;
}

type Routes = Record<string, (sent: unknown, url: URL) => Reply | Promise<Reply>>;

const ok = (body: unknown): Reply => ({ status: 200, body });

const refused = (status: number, code: string, title: string): Reply => ({
  status,
  body: { type: "about:blank", status, code, title, detail: `${title}.`, fix: "None." },
});

const sentIn = async (request: IncomingMessage): Promise<unknown> => {
  let text = "";
  for await (const chunk of request.setEncoding("utf8")) text += chunk;
  return text === "" ? null : JSON.parse(text);
};

const serve = async (routes: Routes): Promise<{ origin: string; close: () => Promise<void> }> => {
  const server = createHttpServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const route = routes[`${request.method} ${url.pathname}`];
    const { status, body } =
      route === undefined ? refused(404, "NotFound", "Not found") : await route(await sentIn(request), url);
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
};

const open = async (t: TestContext, path: string, routes: Routes) => {
  const { origin, close } = await serve(routes);
  const { root, client } = renderAppWithClient(origin, path);
  t.after(async () => {
    root.unmount();
    await new Promise((resolve) => setImmediate(resolve));
    await close();
  });
  return client;
};

const signedInAs = (role: "Owner" | "Member"): Routes => ({
  "GET /v1/whoami": () =>
    ok({
      tenant: { tenantId: "tnt_a", name: "Tenant", tier: "Free", createdAt: 1, updatedAt: 1 },
      principal: {
        principalId: "prn_a",
        tenantId: "tnt_a",
        email: "user@example.com",
        role,
        createdAt: 1,
        updatedAt: 1,
      },
    }),
});

const SETTINGS = { failureLimit: 10, keptBaseImages: 3, maxSecretSets: 100 };

const FAILING = {
  prebuildConfigurationId: "pbc_a",
  repository: "https://github.com/acme/app",
  branch: "main",
  secretSetIds: ["sst_npm"],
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

const PERSONA = {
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
};

const START_PATH =
  "/t/tnt_a/sessions/new?source=prompt&persona=prs_a&repo=acme/app&model=claude-sonnet-5-5&prompt=Fix%20the%20config";

const START = {
  personaId: "prs_a",
  repository: "https://github.com/acme/app",
  model: "claude-sonnet-5-5",
  prompt: "Fix the config",
};

const pressWhenEnabled = async (name: string) => {
  const button = await screen.findByRole<HTMLButtonElement>("button", { name });
  await waitFor(() => assert.equal(button.disabled, false));
  fireEvent.click(button);
};

after(() => unregisterDom());

test("a start refused because the prebuild is failing starts again without the prebuild in one step", async (t) => {
  const starts: unknown[] = [];
  await open(t, START_PATH, {
    ...signedInAs("Owner"),
    "GET /v1/personas": () => ok(page([PERSONA])),
    "GET /v1/prebuild-configurations": () => ok(page([FAILING])),
    "POST /v1/sessions": (sent) => {
      starts.push(sent);
      return starts.length === 1
        ? refused(409, "PrebuildFailing", "Prebuild failing")
        : refused(503, "NoHostAvailable", "No host available");
    },
  });

  await pressWhenEnabled("Start session");
  await screen.findByText("Prebuild failing");
  fireEvent.click(screen.getByRole("button", { name: "Start without prebuild" }));

  await waitFor(() => assert.deepEqual(starts, [START, { ...START, noPrebuild: true }]));
});

test("a start with an empty model leaves the model out", async (t) => {
  const starts: unknown[] = [];
  await open(t, START_PATH.replace("&model=claude-sonnet-5-5", ""), {
    ...signedInAs("Owner"),
    "GET /v1/personas": () => ok(page([PERSONA])),
    "GET /v1/prebuild-configurations": () => ok(page([])),
    "POST /v1/sessions": (sent) => {
      starts.push(sent);
      return refused(503, "NoHostAvailable", "No host available");
    },
  });

  await pressWhenEnabled("Start session");
  await screen.findByText("No host available");

  const { model: _, ...withoutModel } = START;
  assert.deepEqual(starts, [withoutModel]);
});

test("a start in flight locks the prebuild choice, so the same prompt cannot start twice", async (t) => {
  await open(t, START_PATH, {
    ...signedInAs("Owner"),
    "GET /v1/personas": () => ok(page([PERSONA])),
    "GET /v1/prebuild-configurations": () => ok(page([])),
    "POST /v1/sessions": () => new Promise<Reply>(() => undefined),
  });

  await pressWhenEnabled("Start session");
  await screen.findByRole("button", { name: "Starting..." });

  const choice = screen.getByRole("checkbox", { name: /Start without prebuild/ });
  assert.equal(choice.getAttribute("aria-disabled"), "true");
});

test("a refused prebuild lookup shows the refusal instead of a repository without a prebuild", async (t) => {
  await open(t, START_PATH, {
    ...signedInAs("Owner"),
    "GET /v1/personas": () => ok(page([PERSONA])),
    "GET /v1/prebuild-configurations": () => refused(403, "Forbidden", "Prebuilds not readable"),
  });

  await screen.findByText("Prebuilds not readable");
  assert.equal(screen.queryByText(/This repository has no prebuild/), null);
});

test("a Member cannot change a prebuild's status", async (t) => {
  await open(t, "/t/tnt_a/prebuilds/pbc_a", {
    ...signedInAs("Member"),
    "GET /v1/prebuild-configurations/pbc_a": () => ok(FAILING),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/prebuilds": () => ok(page([])),
    "GET /v1/secret-sets": () => ok(page([])),
  });

  await screen.findByText("Only an Owner changes the status.");
  assert.equal(screen.getByRole<HTMLButtonElement>("button", { name: "Set Active" }).disabled, true);
  assert.equal(screen.getByRole<HTMLButtonElement>("button", { name: "Set Inactive" }).disabled, true);
});

test("an Owner who sets a failing prebuild Active sends Active", async (t) => {
  const statusSets: unknown[] = [];
  await open(t, "/t/tnt_a/prebuilds/pbc_a", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-configurations/pbc_a": () => ok(FAILING),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/prebuilds": () => ok(page([])),
    "GET /v1/secret-sets": () => ok(page([])),
    "PUT /v1/prebuild-configurations/pbc_a/status": (sent) => {
      statusSets.push(sent);
      return ok(FAILING);
    },
  });

  await pressWhenEnabled("Set Active");

  await waitFor(() => assert.deepEqual(statusSets, [{ status: "Active" }]));
});

test("checking one secret set keeps the set another Owner attached after the page loaded", async (t) => {
  let stored = FAILING;
  const patches: unknown[] = [];
  const secretSet = (secretSetId: string, name: string) => ({
    secretSetId,
    tenantId: "tnt_a",
    name,
    keys: [],
    createdAt: 1,
    updatedAt: 1,
  });
  await open(t, "/t/tnt_a/prebuilds/pbc_a", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-configurations/pbc_a": () => ok(stored),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/prebuilds": () => ok(page([])),
    "GET /v1/secret-sets": () =>
      ok(page([secretSet("sst_npm", "Registry"), secretSet("sst_maps", "Maps"), secretSet("sst_cloud", "Cloud")])),
    "PATCH /v1/prebuild-configurations/pbc_a": (sent) => {
      patches.push(sent);
      return ok({ ...stored, secretSetIds: ["sst_npm", "sst_maps", "sst_cloud"] });
    },
  });

  await pressWhenEnabled("Edit");
  const cloud = await screen.findByRole("checkbox", { name: /Cloud/ });
  stored = { ...FAILING, secretSetIds: ["sst_npm", "sst_maps"] };
  fireEvent.click(cloud);

  await waitFor(() => assert.deepEqual(patches, [{ secretSetIds: ["sst_npm", "sst_maps", "sst_cloud"] }]));
});

test("leaving an unedited limit does not write back the value another Owner replaced", async (t) => {
  let stored = SETTINGS;
  const patches: unknown[] = [];
  const client = await open(t, "/t/tnt_a/settings", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-settings": () => ok(stored),
    "PATCH /v1/prebuild-settings": (sent) => {
      patches.push(sent);
      return ok({ ...stored, maxSecretSets: 7 });
    },
  });

  await pressWhenEnabled("Edit");
  const failureLimit = await screen.findByLabelText<HTMLInputElement>("Failed builds before Failed");
  stored = { ...SETTINGS, failureLimit: 25 };
  await client.refetchQueries({ queryKey: ["tnt_a", "prebuilds", "settings"] });
  await waitFor(() => assert.equal(failureLimit.value, "25"));
  fireEvent.focusOut(failureLimit);
  const maxSecretSets = screen.getByLabelText("Secret sets per repository");
  fireEvent.change(maxSecretSets, { target: { value: "7" } });
  fireEvent.focusOut(maxSecretSets);

  await waitFor(() => assert.deepEqual(patches, [{ maxSecretSets: 7 }]));
});

const PREVIEW = {
  repository: "https://github.com/acme/app",
  configSource: "RepositoryFile",
  commands: [],
  containerEnv: {},
  branch: "main",
  inputDigest: "d4".repeat(32),
  findings: [],
  keyFiles: ["package-lock.json"],
};

const templateVersion = (prebuildTemplateVersion: number) => ({
  prebuildTemplateVersion,
  summary: `Node with npm, version ${prebuildTemplateVersion}`,
  installs: [],
  toolchains: [],
  digest: "a1".repeat(32),
});

const pullRequest = (pullRequestNumber: number, state: string) => ({
  repository: "https://github.com/acme/app",
  branch: "tumpel/prebuild-setup",
  baseBranch: "main",
  pullRequestNumber,
  url: `https://github.com/acme/app/pull/${pullRequestNumber}`,
  state,
});

const checkRepository = async (repository: string) => {
  fireEvent.change(await screen.findByLabelText("Repository"), { target: { value: repository } });
  fireEvent.change(screen.getByLabelText("Build branch"), { target: { value: "main" } });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
};

test("a covered repository proposes its default branch and checks it", async (t) => {
  const previews: unknown[] = [];
  await open(t, "/t/tnt_a/prebuilds/new", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/secret-sets": () => ok(page([])),
    "GET /v1/github-connection/repositories": () =>
      ok(
        page([
          {
            owner: "acme",
            name: "app",
            defaultBranch: "trunk",
            private: false,
            htmlUrl: "https://github.com/acme/app",
          },
        ]),
      ),
    "POST /v1/prebuilds/preview": (sent) => {
      previews.push(sent);
      return ok({ ...PREVIEW, branch: "trunk" });
    },
  });

  fireEvent.change(await screen.findByLabelText("Repository"), { target: { value: "https://github.com/acme/app" } });
  await waitFor(() => assert.equal(screen.getByLabelText<HTMLInputElement>("Build branch").value, "trunk"));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await screen.findByText(/The branch can build/);

  assert.deepEqual(previews, [
    { source: "RepositoryFile", repository: "https://github.com/acme/app", branch: "trunk" },
  ]);
});

test("a finding on the branch shows its fix and keeps Onboard disabled", async (t) => {
  const finding = {
    code: "ToolchainMismatch",
    field: ".nvmrc",
    detail: "The repository pins another Node.",
    fix: "Update .nvmrc.",
  };
  await open(t, "/t/tnt_a/prebuilds/new", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/secret-sets": () => ok(page([])),
    "POST /v1/prebuilds/preview": () => ok({ ...PREVIEW, findings: [finding] }),
  });

  await checkRepository("https://github.com/acme/app");
  await screen.findByText("Update .nvmrc.");
  fireEvent.click(screen.getByRole("button", { name: /Review/ }));

  assert.equal((await screen.findByRole<HTMLButtonElement>("button", { name: "Onboard" })).disabled, true);
});

test("a config without matched key files after a closed pull request opens a new one with the newest template", async (t) => {
  const opened: unknown[] = [];
  let catalogReads = 0;
  await open(t, "/t/tnt_a/prebuilds/new", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/secret-sets": () => ok(page([])),
    "POST /v1/prebuilds/preview": () => ok({ ...PREVIEW, keyFiles: [] }),
    "GET /v1/prebuild-templates": () => {
      catalogReads += 1;
      return catalogReads === 1
        ? refused(503, "StorageFailed", "Templates unavailable")
        : ok(page([{ prebuildTemplateId: "npm", versions: [templateVersion(2), templateVersion(1)] }]));
    },
    "GET /v1/prebuild-templates/pull-request": () => ok(pullRequest(41, "Closed")),
    "POST /v1/prebuild-templates/pull-request": (sent) => {
      opened.push(sent);
      return ok(pullRequest(42, "Open"));
    },
  });

  await checkRepository("https://github.com/acme/app");
  await screen.findByText("Templates unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Check again" }));
  await screen.findByText(/was closed without merging/);
  fireEvent.click(screen.getByRole("button", { name: "Open pull request" }));

  await screen.findByRole("link", { name: "#42" });
  assert.deepEqual(opened, [
    {
      repository: "https://github.com/acme/app",
      branch: "main",
      prebuildTemplateId: "npm",
      prebuildTemplateVersion: 2,
      replace: true,
    },
  ]);
});

test("a pull request that opens after the Owner moved to another repository stays with the first one", async (t) => {
  const opened = pullRequest(42, "Open");
  const finish: (() => void)[] = [];
  const client = await open(t, "/t/tnt_a/prebuilds/new", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/secret-sets": () => ok(page([])),
    "POST /v1/prebuilds/preview": () => refused(409, "DevcontainerMissing", "No devcontainer config"),
    "GET /v1/prebuild-templates": () => ok(page([{ prebuildTemplateId: "npm", versions: [templateVersion(2)] }])),
    "GET /v1/prebuild-templates/pull-request": () => refused(404, "NotFound", "No template pull request"),
    "POST /v1/prebuild-templates/pull-request": () =>
      new Promise<Reply>((resolve) => finish.push(() => resolve(ok(opened)))),
  });
  const shownFor = (repository: string) =>
    client.getQueryData(["tnt_a", "prebuilds", "templatePullRequest", repository, "main"]);

  await checkRepository("https://github.com/acme/app");
  await pressWhenEnabled("Open pull request");
  await waitFor(() => assert.equal(finish.length, 1));
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  await checkRepository("https://github.com/acme/other");
  await screen.findByRole("button", { name: "Open pull request" });
  for (const answer of finish) answer();
  await waitFor(() => assert.equal(client.isMutating(), 0));

  assert.deepEqual(shownFor("https://github.com/acme/app"), opened);
  assert.equal(shownFor("https://github.com/acme/other"), null);
});

test("a check that started before a pull request opened cannot hide the opened one", async (t) => {
  const opened = pullRequest(42, "Open");
  const finishOpen: (() => void)[] = [];
  const finishRead: (() => void)[] = [];
  let reads = 0;
  const client = await open(t, "/t/tnt_a/prebuilds/new", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/secret-sets": () => ok(page([])),
    "POST /v1/prebuilds/preview": () => refused(409, "DevcontainerMissing", "No devcontainer config"),
    "GET /v1/prebuild-templates": () => ok(page([{ prebuildTemplateId: "npm", versions: [templateVersion(2)] }])),
    "GET /v1/prebuild-templates/pull-request": () => {
      reads += 1;
      const none = refused(404, "NotFound", "No template pull request");
      return reads === 1 ? none : new Promise<Reply>((resolve) => finishRead.push(() => resolve(none)));
    },
    "POST /v1/prebuild-templates/pull-request": () =>
      new Promise<Reply>((resolve) => finishOpen.push(() => resolve(ok(opened)))),
  });
  const queryKey = ["tnt_a", "prebuilds", "templatePullRequest", "https://github.com/acme/app", "main"];

  await checkRepository("https://github.com/acme/app");
  await pressWhenEnabled("Open pull request");
  fireEvent.click(screen.getByRole("button", { name: "Check again" }));
  await waitFor(() => assert.deepEqual([finishOpen.length, finishRead.length], [1, 1]));
  for (const answer of finishOpen) answer();
  await waitFor(() => assert.equal(client.isMutating(), 0));
  for (const answer of finishRead) answer();
  await waitFor(() => assert.equal(client.isFetching({ queryKey }), 0));

  assert.deepEqual(client.getQueryData(queryKey), opened);
});

test("a 403 on the template pull request reaches the caller even when its body says NotFound", async (t) => {
  const { origin, close } = await serve({
    "GET /v1/prebuild-templates/pull-request": (_sent, url) =>
      refused(url.searchParams.get("branch") === "main" ? 403 : 404, "NotFound", "No template pull request"),
  });
  t.after(close);
  const api = createHttpApi(
    origin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    () => undefined,
  );

  await assert.rejects(api.getPrebuildTemplatePullRequest("https://github.com/acme/app", "main"));
  assert.equal(await api.getPrebuildTemplatePullRequest("https://github.com/acme/app", "next"), null);
});

test("a build poll stops for the log and then for the build when each read fails", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let logFails = false;
  let buildFails = false;
  const building = {
    prebuildId: "pbd_a",
    tenantId: "tnt_a",
    prebuildConfigurationId: "pbc_a",
    repository: "https://github.com/acme/app",
    branch: "main",
    headSha: "4f2a9c1e0b7d",
    key: { inputDigest: "d4".repeat(32), guestImageDigest: "4b".repeat(32) },
    status: { state: "Building" },
    startedBy: { kind: "Onboarding", principalId: "prn_a" },
    startedAt: "2026-12-21T13:58:00Z",
    logUrl: "https://api.example.com/v1/sessions/ses_build/transcript",
    createdAt: 1,
    updatedAt: 1,
  };
  const client = await open(t, "/t/tnt_a/prebuilds/pbc_a", {
    ...signedInAs("Owner"),
    "GET /v1/prebuild-configurations/pbc_a": () => ok(FAILING),
    "GET /v1/prebuild-settings": () => ok(SETTINGS),
    "GET /v1/secret-sets": () => ok(page([])),
    "GET /v1/prebuilds": () =>
      buildFails ? refused(503, "StorageFailed", "Builds not readable") : ok(page([building])),
    "GET /v1/sessions/ses_build/transcript": (_sent, url) => {
      if (url.searchParams.has("compact")) {
        return refused(422, "TranscriptLineUnreadable", "Transcript line is not JSON");
      }
      return logFails
        ? refused(503, "StorageFailed", "Log not readable")
        : ok({
            form: "Raw",
            sessionState: "Running",
            lines: [
              {
                sessionId: "ses_build",
                lineSeq: 1,
                tenantId: "tnt_a",
                turnId: "trn_a",
                text: "added 1312 packages",
                createdAt: 1,
              },
            ],
            cursor: 1,
            finished: true,
          });
    },
  });
  const reading = (kind: "newest" | "log") => client.isFetching({ queryKey: ["tnt_a", "prebuilds", kind] });
  const settled = async () => {
    while (client.isFetching({ queryKey: ["tnt_a", "prebuilds"] }) > 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  await screen.findByText("added 1312 packages");
  await settled();
  logFails = true;
  t.mock.timers.tick(5_000);
  assert.deepEqual([reading("newest"), reading("log")], [1, 1]);
  await screen.findByText("Log not readable");
  await settled();

  buildFails = true;
  t.mock.timers.tick(5_000);
  assert.deepEqual([reading("newest"), reading("log")], [1, 0]);
  await screen.findByText("Builds not readable");
  await settled();

  t.mock.timers.tick(5_000);
  assert.deepEqual([reading("newest"), reading("log")], [0, 0]);
});

test("a session that builds a prebuild shows its plain log lines instead of a compact transcript", async (t) => {
  const turn = {
    turnId: "trn_a",
    tenantId: "tnt_a",
    sessionId: "ses_build",
    boxId: "box_a",
    state: "Completed",
    lineCount: 1,
    createdAt: 1,
    updatedAt: 2,
  };
  await open(t, "/t/tnt_a/sessions/ses_build", {
    ...signedInAs("Owner"),
    "GET /v1/harnesses": () =>
      ok(
        page([
          {
            harness: "ClaudeCode",
            harnessVersion: "2.1.0",
            credentialChoice: "CatalogOrder",
            credentials: [],
            personaFilePaths: [],
            installRecipe: { kind: "Npm", package: "@anthropic-ai/claude-code", packageVersion: "2.1.0" },
            compactTranscript: true,
            goals: false,
          },
        ]),
      ),
    "GET /v1/sessions/ses_build": () =>
      ok({
        sessionId: "ses_build",
        name: "calm heron",
        tenantId: "tnt_a",
        principalId: "prn_a",
        hostId: "hst_a",
        boxId: "box_a",
        personaId: "pbc_a",
        repository: "https://github.com/acme/app",
        origin: { kind: "Prompt" },
        startedBy: { kind: "Person", principalId: "prn_a" },
        tags: [],
        harness: "ClaudeCode",
        harnessVersion: "2.1.0",
        model: "prebuild",
        state: "Archived",
        lastTurnId: "trn_a",
        lastTurnState: "Completed",
        lastTurnAt: "2026-12-21T13:58:00Z",
        lastTurn: { ...turn, prompt: "Run the setup step." },
        prebuildLayer: { layer: "None", reason: "BuildsPrebuild", detail: "the session builds a prebuild" },
        boxRetention: "Auto",
        createdAt: 1,
        updatedAt: 2,
      }),
    "GET /v1/sessions/ses_build/turns": () => ok(page([turn])),
    "GET /v1/turns/trn_a": () => ok({ ...turn, prompt: "Run the setup step." }),
    "GET /v1/sessions/ses_build/transcript": (_sent, url) =>
      url.searchParams.has("compact")
        ? refused(422, "TranscriptLineUnreadable", "Transcript line is not JSON")
        : ok({
            form: "Raw",
            sessionState: "Archived",
            lines: [
              {
                sessionId: "ses_build",
                lineSeq: 1,
                tenantId: "tnt_a",
                turnId: "trn_a",
                text: "added 1312 packages",
                createdAt: 1,
              },
            ],
            cursor: 1,
            finished: true,
          }),
  });

  await screen.findByText("added 1312 packages", undefined, { timeout: 10_000 });
  assert.equal(screen.queryByRole("checkbox", { name: "Compact" }), null);
});
