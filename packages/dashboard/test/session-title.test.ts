import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { fireEvent, renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";
import { page, withoutPrompt } from "./page.ts";

const ids = { tenantId: "tnt_a", sessionId: "ses_a", boxId: "box_a" };
const turn = {
  ...ids,
  turnId: "trn_a",
  prompt: "Fix the bug.",
  state: "Completed",
  lineCount: 0,
  createdAt: 1,
  updatedAt: 2,
};
const session = {
  ...ids,
  title: "First title",
  principalId: "prn_a",
  hostId: "hst_a",
  personaId: "prs_a",
  repository: "https://github.com/owner/repo-name",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  spineItem: "https://tracker.example.com:99999/items/1",
  tags: [],
  harness: "ClaudeCode",
  harnessVersion: "2.1.4",
  state: "Idle",
  lastTurnId: turn.turnId,
  lastTurnState: "Completed",
  lastTurnAt: "2026-12-01T12:00:00Z",
  lastTurn: withoutPrompt(turn),
  boxRetention: "Auto",
  boxMemoryMib: 4096,
  createdAt: 1,
  updatedAt: 2,
};

after(() => unregisterDom());

test("a title typed while the one before it saves stays in the field and is saved next", async (t) => {
  let stored = session;
  const sent: string[] = [];
  const firstSave = Promise.withResolvers<void>();
  const controlPlane = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");
    const reply = (answer: unknown) => {
      response.writeHead(answer === undefined ? 404 : 200, { "content-type": "application/json" });
      response.end(JSON.stringify(answer ?? {}));
    };
    if (request.method === "PUT") {
      const { title } = JSON.parse(body);
      sent.push(title);
      if (sent.length === 1) await firstSave.promise;
      stored = { ...stored, title };
      return reply(stored);
    }
    const nothing = page([]);
    reply(
      {
        "/v1/sessions": page([stored]),
        "/v1/personas": nothing,
        "/v1/harnesses": nothing,
        "/v1/sessions/ses_a": stored,
        "/v1/sessions/ses_a/view": {
          session: stored,
          turns: page([withoutPrompt(turn)]),
          snapshots: nothing,
          credentialHandovers: nothing,
          stopFailures: nothing,
          triggers: nothing,
        },
      }[pathname],
    );
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`;
  const { root, client } = renderAppWithClient(origin, "/t/tnt_a/sessions/ses_a?panel=details");
  t.after(async () => {
    root.unmount();
    client.clear();
    await new Promise((resolve) => setImmediate(resolve));
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  });

  const field = await screen.findByLabelText<HTMLInputElement>("What this session is called", undefined, {
    timeout: 20_000,
  });
  screen.getAllByText("https://tracker.example.com:99999/items/1");
  const type = (value: string) => fireEvent.input(field, { target: { value } });
  type("Second title");
  fireEvent.focusOut(field);
  await waitFor(() => assert.deepEqual(sent, ["Second title"]));
  type("Third title");
  fireEvent.focusOut(field);
  type("Third title, still typing");
  assert.deepEqual(sent, ["Second title"]);

  firstSave.resolve();
  await waitFor(() => assert.deepEqual(sent, ["Second title", "Third title"]));
  await waitFor(() => assert.equal(stored.title, "Third title"));
  assert.equal(field.isConnected, true);
  assert.equal(field.value, "Third title, still typing");
});
