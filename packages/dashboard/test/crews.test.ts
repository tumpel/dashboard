import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import type { Root } from "react-dom/client";
import { newestByCrew } from "../src/crew-work.ts";
import { fireEvent, renderApp, screen, unregisterDom, waitFor, within } from "./app.ts";
import { page } from "./page.ts";

const { act } = await import("react");

const WAIT = { timeout: 20_000 };

const crew = {
  crewId: "crw_a",
  tenantId: "tnt_a",
  name: "Release crew",
  foremanPersonaId: "prs_a",
  members: [{ personaId: "prs_a", description: "Builds" }],
  picker: { kind: "Foreman" },
  createdAt: 1,
  updatedAt: 1,
};

const summary = {
  subscriptionId: "sub_a",
  tenantId: "tnt_a",
  sessionId: "ses_a",
  events: ["TurnCompleted" as const],
  crewTags: ["crew:a"],
  crewId: "crw_a",
  expiresAt: "2099-01-01T00:00:00Z",
  cursorEventId: 0,
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  createdAt: Date.now() - 3 * 60 * 60 * 1000,
  updatedAt: 1,
  state: "Active" as const,
};

const refusal = (code: string, title: string) => ({ code, title, detail: "Detail.", fix: "Fix." });

const openPage = async (
  t: import("node:test").TestContext,
  path: string,
  answer: (method: string, url: URL, body: string) => { status: number; body: unknown } | undefined,
): Promise<string[]> => {
  const requests: string[] = [];
  const controlPlane = createHttpServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const method = request.method ?? "GET";
    let sent = "";
    for await (const chunk of request) sent += chunk;
    requests.push(`${method} ${url.pathname}${url.search}`);
    const { status, body } = answer(method, url, sent) ??
      {
        "/v1/crews": { status: 200, body: page([crew]) },
        "/v1/crews/crw_a": { status: 200, body: crew },
        "/v1/personas": { status: 200, body: page([]) },
        "/v1/arbiters": { status: 200, body: page([]) },
        "/v1/sessions": { status: 200, body: page([]) },
      }[url.pathname] ?? { status: 404, body: refusal("NotFound", "Not found") };
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const root: Root = renderApp(`http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`, path);
  t.after(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await act(async () => root.unmount());
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  });
  return requests;
};

after(() => unregisterDom());

test("an old crew link opens the crew's work, and a pause moves the work to Paused", async (t) => {
  const goal = "Every release issue is closed.";
  let paused: string | null = null;
  const stored = () =>
    paused === null
      ? { ...summary, goal }
      : {
          ...summary,
          goal,
          state: "Paused",
          reason: { kind: "ByRequest", message: paused },
          pausedAt: new Date().toISOString(),
        };
  const requests = await openPage(t, "/t/tnt_a/personas/crews/crw_a", (method, url, body) => {
    if (url.pathname === "/v1/subscriptions") {
      const kept = url.searchParams.get("state") === stored().state;
      return { status: 200, body: page(kept ? [stored()] : []) };
    }
    if (method === "POST" && url.pathname === "/v1/subscriptions/sub_a/pause") paused = JSON.parse(body).message;
    if (url.pathname.startsWith("/v1/subscriptions/sub_a")) {
      return { status: 200, body: { ...stored(), prompt: "Close them one by one." } };
    }
  });

  const card = await screen.findByRole("article", { name: goal }, WAIT);
  assert.equal(requests.includes("GET /v1/subscriptions/sub_a"), false);
  fireEvent.click(within(card).getByRole("button", { name: "Details" }));
  fireEvent.input(await screen.findByLabelText("Why you pause it", undefined, WAIT), {
    target: { value: "Which issue goes first?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Pause the work" }));

  await screen.findByRole("button", { name: "Paused", pressed: true }, WAIT);
  await waitFor(() => {
    within(screen.getByRole("article", { name: goal })).getByText("Which issue goes first?");
  }, WAIT);
});

test("work from a control plane that leaves the goal out shows when it started", async (t) => {
  const requests = await openPage(t, "/t/tnt_a/crews/crw_a", (_method, url) =>
    url.pathname === "/v1/subscriptions"
      ? { status: 200, body: page(url.searchParams.get("state") === "Active" ? [summary] : []) }
      : undefined,
  );

  await screen.findByRole("article", { name: "Work started 3 hr. ago" }, WAIT);
  assert.equal(requests.includes("GET /v1/subscriptions/sub_a"), false);
});

test("a control plane that cannot filter by crew tells the person to update it", async (t) => {
  await openPage(t, "/t/tnt_a/crews/crw_a", (_method, url) => {
    if (url.pathname !== "/v1/subscriptions") return undefined;
    if (url.searchParams.has("crewId")) return { status: 400, body: refusal("InvalidRequest", "Invalid list query") };
    return { status: 200, body: page([]) };
  });

  await screen.findByText("Your control plane cannot list a crew's work yet", undefined, WAIT);
});

test("a crew with several open works shows the newest", () => {
  const newest = newestByCrew([
    { ...summary, subscriptionId: "sub_old", createdAt: 1 },
    { ...summary, subscriptionId: "sub_new", createdAt: 3 },
    { ...summary, subscriptionId: "sub_middle", createdAt: 2 },
    { ...summary, subscriptionId: "sub_no_crew", crewId: undefined, createdAt: 4 },
  ]);

  assert.deepEqual(
    [...newest].map(([crewId, work]) => [crewId, work.subscriptionId]),
    [["crw_a", "sub_new"]],
  );
});
