import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const storybookDirectory = join(import.meta.dirname, "../packages/dashboard/dist-storybook");
const outputDirectory = join(import.meta.dirname, "../.tmp/mobile-screenshots");
const check = process.argv.includes("--check");
const metricsPhoneStory = "dashboard-metrics-metrics--overview-on-a-phone";
const revokePhoneStory = "dashboard-hosts-revokehost--fifty-lines";
const connectionLoadingPhoneStory = "dashboard-connections-connectionlist--loading-390-px";
const connectionLongLoginPhoneStory = "dashboard-connections-connectionlist--long-account-login-390-px";
const personaLongPathPhoneStory = "dashboard-personas-personaform--long-file-path-390-px";
const personaLongPath = ".claude/agents/a-particularly-long-reviewer-agent-name-that-keeps-going/reviewer.md";
const listedTurnStory = "dashboard-sessions-sessionpage--opened-at-a-listed-turn";
const listedTurn = "trn_ses_long_6";
const waitingPromptStory = "dashboard-sessions-sessionpage--prompt-waiting-over-http";
const checkedStories = new Set([
  metricsPhoneStory,
  revokePhoneStory,
  connectionLoadingPhoneStory,
  connectionLongLoginPhoneStory,
  personaLongPathPhoneStory,
  listedTurnStory,
  waitingPromptStory,
]);
const fiftyLineName = `${"x\n".repeat(49)}x`;
const viewports = [
  { name: "390x844", width: 390, height: 844 },
  { name: "360x800", width: 360, height: 800 },
  ...(check ? [{ name: "1280x800", width: 1280, height: 800 }] : []),
];
const contentTypes = new Map([
  [".css", "text/css"],
  [".html", "text/html"],
  [".js", "text/javascript"],
  [".json", "application/json"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".woff2", "font/woff2"],
  [".webmanifest", "application/manifest+json"],
]);

const index = JSON.parse(await readFile(join(storybookDirectory, "index.json"), "utf8"));
const stories = Object.values(index.entries).filter(
  (entry) => entry.type === "story" && (!check || checkedStories.has(entry.id)),
);

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  const relativePath = normalize(pathname === "/" ? "index.html" : pathname.slice(1));
  const filePath = join(storybookDirectory, relativePath);
  const file = await stat(filePath);
  response.writeHead(200, { "Content-Type": contentTypes.get(extname(filePath)) ?? "application/octet-stream" });
  createReadStream(filePath, { start: 0, end: file.size - 1 }).pipe(response);
});

await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});

const address = server.address();
if (address === null || typeof address === "string") {
  throw new Error("The mobile screenshot server did not bind to a TCP port.");
}

const answerWaitingSession = async (page) => {
  const ids = { tenantId: "tnt_placeholder01", sessionId: "ses_waiting", boxId: "box_ses_waiting" };
  const times = { createdAt: 1_794_700_000_000, updatedAt: 1_794_700_000_000 };
  const turns = Array.from({ length: 8 }, (_, index) => ({
    ...ids,
    ...times,
    turnId: `trn_ses_waiting_${index + 1}`,
    state: index < 6 ? "Completed" : "Offered",
    prompt: `Prompt ${index + 1}`,
    lineCount: 0,
  }));
  const session = {
    ...ids,
    ...times,
    name: "patient heron",
    principalId: "prn_placeholder01",
    hostId: "hst_placeholder01",
    personaId: "prs_builder",
    repository: "https://github.com/acme/docs",
    origin: { kind: "Prompt" },
    startedBy: { kind: "Person", principalId: "prn_placeholder01" },
    tags: [],
    harness: "ClaudeCode",
    harnessVersion: "2.1.4",
    boxRetention: "Auto",
    boxMemoryMib: 4096,
    state: "Idle",
    lastTurnId: "trn_ses_waiting_8",
    lastTurnAt: "2026-11-15T13:00:00Z",
  };
  const readSession = (lastTurn) => ({ ...session, lastTurn, lastTurnState: lastTurn.state });
  const list = (items) => ({ items, nextCursor: null });
  const refuse = (status, code, title) => [
    status,
    { type: "about:blank", title, status, code, detail: `${title}.`, fix: "Read the session again." },
  ];
  const answer = (call) => {
    if (call === "GET /v1/sessions/ses_waiting/view") {
      const empty = { snapshots: list([]), credentialHandovers: list([]), stopFailures: list([]), triggers: list([]) };
      const summaries = turns.map(({ prompt, ...summary }) => summary).toReversed();
      return [200, { session: readSession(summaries[0]), turns: list(summaries), ...empty }];
    }
    const waiting = turns.filter(({ state }) => state === "Offered");
    const cancelled = waiting.find(({ turnId }) => call === `POST /v1/turns/${turnId}/cancel`);
    if (cancelled !== undefined) {
      const detail = "user@example.com cancelled the turn while it waited";
      Object.assign(cancelled, { state: "Failed", reason: "Cancelled", detail, failedAt: "2026-11-15T13:02:00Z" });
      return [200, cancelled];
    }
    if (call === "POST /v1/sessions/ses_waiting/stop") {
      if (waiting.length > 0) return refuse(409, "TurnInFlight", "A turn is running");
      session.state = "Stopping";
      return [200, readSession(turns.at(-1))];
    }
    return refuse(404, "NotFound", `No answer for ${call}`);
  };
  await page.route("https://api.example.com/**", (route) => {
    const request = route.request();
    const [status, json] = answer(`${request.method()} ${new URL(request.url()).pathname}`);
    return route.fulfill({ status, json });
  });
};

const browser = await chromium.launch({ headless: true });

for (const viewport of viewports) {
  const viewportDirectory = join(outputDirectory, viewport.name);
  await mkdir(viewportDirectory, { recursive: true });
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  await answerWaitingSession(page);

  for (const story of stories) {
    const url = `http://127.0.0.1:${address.port}/iframe.html?id=${encodeURIComponent(story.id)}&viewMode=story`;
    await page.goto(url, { waitUntil: "networkidle", timeout: 15_000 });
    await page.waitForFunction(
      () => document.fonts.status === "loaded" && document.querySelector("#storybook-root")?.childElementCount,
      undefined,
      { timeout: 15_000 },
    );
    if (story.id === metricsPhoneStory) {
      await page.getByText("Turns ended by outcome", { exact: true }).waitFor();
    }
    if (story.id === personaLongPathPhoneStory) {
      await page.getByLabel(personaLongPath).waitFor();
    }
    if (story.id === revokePhoneStory) {
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const box = await dialog.boundingBox();
      if (box === null || box.y < 0 || box.y + box.height > viewport.height) {
        throw new Error(`${story.name} does not fit in a ${viewport.width}x${viewport.height} viewport.`);
      }
      const scrolling = await dialog.evaluate((element) => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        overflowY: getComputedStyle(element).overflowY,
      }));
      if (scrolling.scrollHeight <= scrolling.clientHeight || !["auto", "scroll"].includes(scrolling.overflowY)) {
        throw new Error(`${story.name} does not scroll its overflowing confirmation.`);
      }
      if (check) {
        await page.getByRole("textbox").fill(fiftyLineName);
        const revoke = page.getByRole("button", { name: "Revoke host", exact: true });
        if (!(await revoke.isEnabled())) throw new Error("The 50-line saved name did not enable Revoke host.");
        await revoke.click();
        await dialog.waitFor({ state: "hidden" });
        await page.getByText("Host revoked. Its connection is closed.", { exact: true }).waitFor();
      }
    }
    if (story.id === listedTurnStory) {
      const turn = page.locator(`[data-message-id="${listedTurn}"]`);
      await turn.waitFor();
      const { offset, growth } = await turn.evaluate((element) => {
        const transcript = element.closest("[data-slot=message-scroller-viewport]");
        const height = transcript.scrollHeight;
        const top = element.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
        for (const message of transcript.querySelectorAll("[data-slot=message-scroller-item]")) {
          message.style.contentVisibility = "visible";
        }
        return { offset: top, growth: transcript.scrollHeight - height };
      });
      if (Math.abs(offset) > 1) {
        throw new Error(`${story.name} opens ${offset}px beside its turn at ${viewport.name}.`);
      }
      if (growth !== 0) {
        throw new Error(`${story.name} changes height by ${growth}px as its messages show, which moves its turn.`);
      }
    }
    if (check && story.id === waitingPromptStory) {
      const details = page.getByRole("button", { name: /^Details/ });
      const cancel = page.getByRole("button", { name: "Cancel the prompt" });
      for (const waiting of [2, 1]) {
        if (await page.getByRole("button", { name: "Stop the session" }).isEnabled()) {
          throw new Error(`${story.name} offers a stop while ${waiting} prompts wait.`);
        }
        await page.getByRole("button", { name: "Show the waiting prompt" }).click();
        await cancel.nth(waiting - 1).click();
        await cancel.nth(waiting - 1).waitFor({ state: "detached" });
        await details.click();
      }
      await page.getByRole("button", { name: "Stop the session" }).click();
      await page.getByRole("button", { name: "Stop session", exact: true }).click();
      await page
        .getByText("Stopping. Tumpel takes the last snapshot, then removes the box.", { exact: true })
        .waitFor();
    }
    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
    }));
    if (widths.document > widths.viewport) {
      throw new Error(`${story.name} renders at ${widths.document}px in a ${widths.viewport}px viewport.`);
    }
    if (!check) {
      await page.screenshot({ path: join(viewportDirectory, `${story.id}.png`), animations: "disabled" });
    }
  }

  await context.close();
}

await browser.close();
await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
if (!check) {
  await writeFile(
    join(outputDirectory, "manifest.json"),
    `${JSON.stringify({ viewports, stories: stories.map(({ id, name, title }) => ({ id, name, title })) }, null, 2)}\n`,
  );
}

console.log(
  check
    ? `Checked ${stories.length * viewports.length} Storybook views`
    : `Captured ${stories.length * viewports.length} screenshots in ${outputDirectory}`,
);
