import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, type TestContext, test } from "node:test";
import { setImmediate as nextTick } from "node:timers/promises";
import type { EventListener, TumpelApi } from "../src/api/port.ts";
import { fireEvent, renderAppWithClient, screen, unregisterDom, waitFor, within } from "./app.ts";
import { page } from "./page.ts";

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

const work = {
  subscriptionId: "sub_a",
  tenantId: "tnt_a",
  sessionId: "ses_a",
  events: ["TurnCompleted"],
  crewTags: ["crew:a"],
  crewId: "crw_a",
  expiresAt: "2099-01-01T00:00:00Z",
  cursorEventId: 0,
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  createdAt: Date.now() - 3 * 60 * 60 * 1000,
  updatedAt: 1,
  state: "Active",
};

type Answers = Record<string, (url: URL, body: string) => [status: number, body: unknown]>;

const open = async (
  t: TestContext,
  path: string,
  answers: Answers,
  live: Partial<Pick<TumpelApi, "followEvents">> = {},
): Promise<string[]> => {
  const requests: string[] = [];
  const controlPlane = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const route = `${request.method} ${url.pathname}`;
    let sent = "";
    for await (const chunk of request) sent += chunk;
    requests.push(`${route}${url.search}`);
    const [status, body] = answers[route]?.(url, sent) ?? [
      404,
      { code: "NotFound", title: route, detail: "", fix: "" },
    ];
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const { root, client } = renderAppWithClient(
    `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`,
    path,
    undefined,
    live,
  );
  t.after(async () => {
    root.unmount();
    client.clear();
    await new Promise((resolve) => setImmediate(resolve));
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  });
  return requests;
};

after(() => unregisterDom());

test("an old crew link opens Open work, and pausing keeps the work on Open work", async (t) => {
  const goal = "Every release issue is closed.";
  let stored: Record<string, unknown> = { ...work, goal };
  await open(t, "/t/tnt_a/personas/crews/crw_a?work=Paused", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [200, page(url.searchParams.get("state") === stored.state ? [stored] : [])],
    "GET /v1/subscriptions/sub_a": () => [200, { ...stored, prompt: "Close them one by one." }],
    "GET /v1/sessions": () => [200, page([])],
    "POST /v1/subscriptions/sub_a/pause": (_url, body) => {
      const reason = { kind: "ByRequest", message: JSON.parse(body).message };
      stored = { ...stored, state: "Paused", reason, pausedAt: new Date().toISOString() };
      return [200, { ...stored, prompt: "Close them one by one." }];
    },
  });

  const article = await screen.findByRole("article", { name: goal }, WAIT);
  fireEvent.click(within(article).getByRole("button", { name: `Unfold ${goal}` }));
  fireEvent.click(await screen.findByRole("button", { name: "Details" }, WAIT));
  fireEvent.input(await screen.findByLabelText("Why you pause it", undefined, WAIT), {
    target: { value: "Which issue goes first?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Pause the work" }));

  await waitFor(() => {
    const dialog = screen.getByRole("dialog", { name: "Work" });
    within(dialog).getByText("Which issue goes first?");
    within(dialog).getByText("Paused");
    screen.getByRole("button", { name: "Open work", pressed: true, hidden: true });
    within(screen.getByRole("article", { name: "Work started 3 hr. ago", hidden: true })).getByText("Paused");
  }, WAIT);
});

test("work without crew tags lists no sessions, and open work with tags asks for non-archived sessions", async (t) => {
  const withoutTags = await open(t, "/t/tnt_a/crews/crw_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [
      200,
      page(url.searchParams.get("state") === "Active" ? [{ ...work, crewTags: [] }] : []),
    ],
  });

  await screen.findByRole("article", { name: "Work started 3 hr. ago" }, WAIT);
  assert.equal(
    withoutTags.some((request) => request.startsWith("GET /v1/sessions")),
    false,
  );
});

test("open work queries archived=false with failed=true then failed=false when unfolded, and ended work lists no sessions", async (t) => {
  const openRequests = await open(t, "/t/tnt_a/crews/crw_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [200, page(url.searchParams.get("state") === "Active" ? [work] : [])],
    "GET /v1/sessions": () => [200, page([])],
  });

  const article = await screen.findByRole("article", { name: "Work started 3 hr. ago" }, WAIT);
  const listCalls = () => openRequests.filter((request) => request.startsWith("GET /v1/sessions?"));
  assert.equal(listCalls().length, 1);
  const [firstCall] = listCalls();
  assert.ok(firstCall !== undefined);
  const failedQuery = new URL(firstCall.slice("GET ".length), "http://127.0.0.1").searchParams;
  assert.equal(failedQuery.get("archived"), "false");
  assert.equal(failedQuery.get("failed"), "true");
  assert.deepEqual(failedQuery.getAll("tag"), ["crew:a"]);

  fireEvent.click(within(article).getByRole("button", { name: "Unfold Work started 3 hr. ago" }));
  await waitFor(() => {
    const calls = listCalls();
    assert.equal(calls.length, 2);
    const secondCall = calls[1];
    assert.ok(secondCall !== undefined);
    const openQuery = new URL(secondCall.slice("GET ".length), "http://127.0.0.1").searchParams;
    assert.equal(openQuery.get("archived"), "false");
    assert.equal(openQuery.get("failed"), "false");
  }, WAIT);

  fireEvent.click(screen.getByRole("button", { name: "Ended" }));
  await screen.findByText("No ended work", undefined, WAIT);
  assert.equal(listCalls().length, 2);
});

test("the crew list shows paused work first, at most three items, and how many more exist", async (t) => {
  const paused = {
    ...work,
    subscriptionId: "sub_paused",
    goal: "First paused work",
    state: "Paused",
    reason: { kind: "CrewFailing" },
    pausedAt: "2026-12-30T10:00:00Z",
  };
  const active = [1, 2, 3, 4].map((number) => ({
    ...work,
    subscriptionId: `sub_active_${number}`,
    goal: `Active work ${number}`,
    state: "Active",
  }));
  await open(t, "/t/tnt_a/crews", {
    "GET /v1/crews": () => [200, page([crew])],
    "GET /v1/subscriptions": (url) => [200, page(url.searchParams.get("state") === "Paused" ? [paused] : active)],
  });

  await screen.findByText("First paused work", undefined, WAIT);
  screen.getByText("Active work 1");
  screen.getByText("Active work 2");
  assert.equal(screen.queryByText("Active work 3"), null);
  screen.getByText("and 2 more");
  const links = screen.getAllByRole("link", { name: /work/i });
  assert.equal(links[0]?.getAttribute("href")?.endsWith("#sub_paused"), true);
});

for (const { key, title } of [
  { key: "crewId", title: "Your control plane cannot list a crew's work yet" },
  { key: "limit", title: "Invalid list query" },
]) {
  test(`a control plane that refuses the ${key} query field shows "${title}"`, async (t) => {
    const detail = `subscriptions.list refused the query: body: Unrecognized key: "${key}"`;
    await open(t, "/t/tnt_a/crews/crw_a", {
      "GET /v1/crews/crw_a": () => [200, crew],
      "GET /v1/subscriptions": () => [400, { code: "InvalidRequest", title: "Invalid list query", detail, fix: "" }],
    });

    await screen.findByRole("heading", { name: title }, WAIT);
  });
}

test("a link to another crew's work offers no pause", async (t) => {
  await open(t, "/t/tnt_a/crews/crw_a#work-sub_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": () => [200, page([])],
    "GET /v1/subscriptions/sub_a": () => [200, { ...work, crewId: "crw_b", goal: "Goal.", prompt: "Plan." }],
  });

  await screen.findByText("This work is not from this crew", undefined, WAIT);
  assert.equal(screen.queryByRole("button", { name: "Pause the work" }), null);
});

test("choosing who picks keeps a roster that changed after the page loaded", async (t) => {
  let stored = crew;
  let sent: unknown;
  await open(t, "/t/tnt_a/crews/crw_a#roster", {
    "GET /v1/crews/crw_a": () => [200, stored],
    "GET /v1/subscriptions": () => [200, page([])],
    "GET /v1/arbiters": () => [
      200,
      page([
        {
          arbiterId: "arb_a",
          tenantId: "tnt_a",
          name: "Judge",
          provider: "OpenRouter",
          model: "a-model",
          secretSetId: "sec_a",
          createdAt: 1,
          updatedAt: 1,
        },
      ]),
    ],
    "PUT /v1/crews/crw_a": (_url, body) => {
      sent = JSON.parse(body);
      return [200, stored];
    },
  });

  await screen.findByRole("option", { name: "Judge" }, WAIT);
  stored = { ...crew, name: "Renamed crew" };
  fireEvent.change(screen.getByLabelText("Picks between members"), { target: { value: "arb_a" } });

  const { name, foremanPersonaId, members } = stored;
  await waitFor(
    () => assert.deepEqual(sent, { name, foremanPersonaId, members, picker: { kind: "Arbiter", arbiterId: "arb_a" } }),
    WAIT,
  );
});

test("ending a foreman turn reads the work's report again, while starting or another session does not", async (t) => {
  const reportedAt = new Date().toISOString();
  let progress = { title: "Release v4", total: 2, done: 0, blocked: 0, reportedAt };
  let tasks: { title: string; state: string; note?: string }[] = [
    { title: "Step one", state: "Open" },
    { title: "Step two", state: "Open" },
  ];
  const listener = Promise.withResolvers<EventListener>();
  const requests = await open(
    t,
    "/t/tnt_a/crews/crw_a#sub_a",
    {
      "GET /v1/crews/crw_a": () => [200, crew],
      "GET /v1/subscriptions": (url) => [
        200,
        page(url.searchParams.get("state") === "Active" ? [{ ...work, progress }] : []),
      ],
      "GET /v1/subscriptions/sub_a": () => [
        200,
        { ...work, goal: "Ship release v4.", prompt: "Plan", report: { title: "Release v4", tasks, reportedAt } },
      ],
      "GET /v1/sessions": () => [200, page([])],
    },
    {
      followEvents: (events) => {
        listener.resolve(events);
        return { setTranscriptFollows: () => undefined, stop: () => undefined };
      },
    },
  );

  await screen.findByText("0 of 2 done", undefined, WAIT);
  await screen.findByText("Step one", undefined, WAIT);
  const reportReads = () => requests.filter((request) => request === "GET /v1/subscriptions/sub_a").length;
  const before = reportReads();

  progress = { title: "Release v4", total: 2, done: 1, blocked: 0, reportedAt };
  tasks = [
    { title: "Step one", state: "Done" },
    { title: "Step two", state: "Open", note: "In review" },
  ];

  const events = await listener.promise;
  events.onEvent({
    event: "TurnStarted",
    eventId: 1,
    tenantId: "tnt_a",
    sessionId: "ses_a",
    turnId: "trn_1",
    createdAt: 1,
  });
  events.onEvent({
    event: "TurnCompleted",
    eventId: 2,
    tenantId: "tnt_a",
    sessionId: "ses_worker",
    turnId: "trn_2",
    createdAt: 2,
  });
  await nextTick();
  assert.equal(reportReads(), before);

  events.onEvent({
    event: "TurnCompleted",
    eventId: 3,
    tenantId: "tnt_a",
    sessionId: "ses_a",
    turnId: "trn_3",
    createdAt: 3,
  });
  await screen.findByText("1 of 2 done", undefined, WAIT);
  await screen.findByText("In review", undefined, WAIT);
  assert.ok(reportReads() > before);
});
