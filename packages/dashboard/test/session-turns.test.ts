import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, type TestContext, test } from "node:test";
import { fireEvent, renderAppWithClient, screen, unregisterDom, waitFor, within } from "./app.ts";
import { page, withoutPrompt } from "./page.ts";

const WAIT = { timeout: 20_000 };

const turn = (turnId: string, createdAt: number, state: string, failure: object = {}) => ({
  turnId,
  tenantId: "tnt_a",
  sessionId: "ses_a",
  boxId: "box_a",
  prompt: `The prompt of ${turnId}.`,
  lineCount: 0,
  createdAt,
  updatedAt: createdAt,
  state,
  ...failure,
});

const older = turn("trn_1", 1, "Completed");
const newer = turn("trn_2", 2, "Completed");
const waiting = turn("trn_2", 2, "Offered");

const openSession = async (
  t: TestContext,
  path: string,
  turnsNow: () => [typeof older, ...(typeof older)[]],
  answer: (route: string) => Promise<unknown> | undefined,
): Promise<void> => {
  const answers = (): Record<string, unknown> => {
    const turns = turnsNow();
    const [lastTurn] = turns;
    const listed = page(turns.map(withoutPrompt));
    const session = {
      sessionId: "ses_a",
      name: "wise owl",
      tenantId: "tnt_a",
      principalId: "prn_a",
      hostId: "hst_a",
      boxId: "box_a",
      personaId: "prs_a",
      repository: "https://github.com/owner/repo-name",
      origin: { kind: "Prompt" },
      startedBy: { kind: "Person", principalId: "prn_a" },
      tags: [],
      harness: "ClaudeCode",
      harnessVersion: "2.1.4",
      state: "Idle",
      lastTurnId: lastTurn.turnId,
      lastTurnState: lastTurn.state,
      lastTurnAt: "2026-12-01T12:00:00Z",
      lastTurn,
      boxRetention: "Auto",
      createdAt: 1,
      updatedAt: 2,
    };
    return {
      "/v1/sessions/ses_a": session,
      "/v1/sessions/ses_a/turns": listed,
      "/v1/sessions/ses_a/view": {
        session: { ...session, lastTurn: withoutPrompt(lastTurn) },
        turns: listed,
        snapshots: page([]),
        credentialHandovers: page([]),
        stopFailures: page([]),
        triggers: page([]),
      },
      "/v1/sessions/ses_a/transcript": { form: "Raw", sessionState: "Idle", lines: [], cursor: 0, finished: true },
      ...Object.fromEntries(turns.map((item) => [`/v1/turns/${item.turnId}`, item])),
    };
  };
  const controlPlane = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://127.0.0.1");
    const held = await answer(`${request.method} ${pathname} ${searchParams.get("turnId") ?? ""}`.trim());
    const body = held ?? answers()[pathname] ?? page([]);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const { root, client } = renderAppWithClient(
    `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`,
    path,
  );
  t.after(async () => {
    root.unmount();
    client.clear();
    await new Promise((resolve) => setTimeout(resolve, 10));
    document.body.innerHTML = "";
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  });
};

window.localStorage.setItem(
  "tumpel.signins",
  JSON.stringify({
    tnt_a: { tenantId: "tnt_a", tenantName: "Tenant", email: "a@example.com", refreshToken: "refresh", signedInAt: 1 },
  }),
);
after(() => unregisterDom());

test("a link to a turn shows no other turn before that turn has loaded", async (t) => {
  const newestRead = Promise.withResolvers<void>();
  const release = Promise.withResolvers<undefined>();
  await openSession(
    t,
    "/t/tnt_a/sessions/ses_a/turns/trn_1",
    () => [newer, older],
    (route) => {
      if (route === "GET /v1/sessions/ses_a/transcript trn_2") newestRead.resolve();
      return route === "GET /v1/sessions/ses_a/transcript trn_1" ? release.promise : undefined;
    },
  );
  await newestRead.promise;
  await screen.findByText("Loading the transcript...", undefined, WAIT);
  await assert.rejects(screen.findByText("The prompt of trn_2.", undefined, { timeout: 500 }));

  release.resolve(undefined);
  await screen.findByText("The prompt of trn_1.", undefined, WAIT);
  await screen.findByText("The prompt of trn_2.", undefined, WAIT);
});

test("a prompt that waits on an idle session blocks the stop until a person cancels it", async (t) => {
  let turns: [typeof older, typeof older] = [waiting, older];
  await openSession(
    t,
    "/t/tnt_a/sessions/ses_a?panel=details",
    () => turns,
    (route) => {
      if (route !== "POST /v1/turns/trn_2/cancel") return undefined;
      const failure = { reason: "Cancelled", detail: "a@example.com cancelled it.", failedAt: "2026-12-01T12:00:00Z" };
      const cancelled = turn("trn_2", 2, "Failed", failure);
      turns = [cancelled, older];
      return Promise.resolve(cancelled);
    },
  );
  const stop = async () =>
    within(await screen.findByRole("dialog", { name: "wise owl" }, WAIT)).getByRole<HTMLButtonElement>("button", {
      name: "Stop the session",
    });
  assert.equal((await stop()).disabled, true);

  fireEvent.click(await screen.findByRole("button", { name: "Cancel the prompt", hidden: true }, WAIT));
  await waitFor(async () => assert.equal((await stop()).disabled, false), WAIT);
  assert.equal(screen.queryByRole("button", { name: "Cancel the prompt", hidden: true }), null);
});
