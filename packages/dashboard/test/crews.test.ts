import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, type TestContext, test } from "node:test";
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

const open = async (t: TestContext, path: string, answers: Answers): Promise<string[]> => {
  const requests: string[] = [];
  const controlPlane = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const route = `${request.method} ${url.pathname}`;
    let sent = "";
    for await (const chunk of request) sent += chunk;
    requests.push(route);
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

let inView = true;
const reports = new Set<() => void>();
globalThis.IntersectionObserver = class extends IntersectionObserver {
  readonly #report: () => void;
  constructor(report: IntersectionObserverCallback) {
    super(report);
    this.#report = () => report([{ isIntersecting: inView } as IntersectionObserverEntry], this);
  }
  override observe(): void {
    reports.add(this.#report);
    queueMicrotask(this.#report);
  }
  override disconnect(): void {
    reports.delete(this.#report);
  }
};

test("an old crew link opens the crew's work, and a pause moves the work to Paused", async (t) => {
  const goal = "Every release issue is closed.";
  let stored: Record<string, unknown> = { ...work, goal };
  await open(t, "/t/tnt_a/personas/crews/crw_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [200, page(url.searchParams.get("state") === stored.state ? [stored] : [])],
    "GET /v1/subscriptions/sub_a": () => [200, { ...stored, prompt: "Close them one by one." }],
    "POST /v1/subscriptions/sub_a/pause": (_url, body) => {
      const reason = { kind: "ByRequest", message: JSON.parse(body).message };
      stored = { ...stored, state: "Paused", reason, pausedAt: new Date().toISOString() };
      return [200, { ...stored, prompt: "Close them one by one." }];
    },
  });

  fireEvent.click(
    within(await screen.findByRole("article", { name: goal }, WAIT)).getByRole("button", { name: "Details" }),
  );
  fireEvent.input(await screen.findByLabelText("Why you pause it", undefined, WAIT), {
    target: { value: "Which issue goes first?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Pause the work" }));

  await waitFor(() => {
    within(screen.getByRole("dialog", { name: "Work" })).getByText("Which issue goes first?");
    screen.getByRole("button", { name: "Paused", pressed: true, hidden: true });
    screen.getByRole("article", { name: goal, hidden: true });
  }, WAIT);
});

test("work without a goal shows when it started, and without crew tags it lists no sessions", async (t) => {
  const requests = await open(t, "/t/tnt_a/crews/crw_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": () => [200, page([{ ...work, crewTags: [] }])],
  });

  await screen.findByRole("article", { name: "Work started 3 hr. ago" }, WAIT);
  screen.getByText("The foreman has started no session yet.");
  assert.equal(requests.includes("GET /v1/sessions"), false);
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

test("a crew that fails to load keeps the way back to the filtered list", async (t) => {
  await open(t, "/t/tnt_a/crews/crw_a?search=release", {
    "GET /v1/crews": () => [200, page([crew])],
    "GET /v1/crews/crw_a": () => [500, { code: "Unexpected", title: "The crew did not load", detail: "", fix: "" }],
  });

  await screen.findByRole("button", { name: "Retry" }, WAIT);
  const back = screen.getByRole("button", { name: "Crews" });
  assert.equal(back.getAttribute("href"), "/t/tnt_a/crews?search=release");
});

test("a paused note reads once it is on screen, and a failed read offers a retry and claims no missing answer", async (t) => {
  inView = false;
  t.after(() => {
    inView = true;
  });
  const question = "Which issue goes first?";
  const pausedAt = "2026-12-01T12:00:00Z";
  const ids = { tenantId: "tnt_a", sessionId: "ses_a" };
  const asked = { ...ids, event: "QuestionAsked", eventId: 7, createdAt: 1, subscriptionId: "sub_a", question };
  const turn = {
    ...ids,
    turnId: "trn_a",
    boxId: "box_a",
    state: "Completed",
    lineCount: 0,
    createdAt: 1,
    updatedAt: 2,
  };
  const paused = { ...work, state: "Paused", reason: { kind: "ByRequest", message: question }, pausedAt };
  const answers: Answers = {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": () => [200, page([paused])],
    "GET /v1/events": () => [200, { events: [asked], lastEventId: 7 }],
    "GET /v1/turns/trn_a/steers": () => [200, page([])],
  };
  const failedRead = { name: "GET /v1/sessions/ses_a/turns" };
  const requests = await open(t, "/t/tnt_a/crews/crw_a?work=Paused", answers);

  await screen.findByRole("article", { name: "Work started 3 hr. ago" }, WAIT);
  assert.equal(requests.includes("GET /v1/events"), false);
  inView = true;
  for (const report of reports) report();
  await screen.findByRole("heading", failedRead, WAIT);
  screen.getByText(question);
  screen.getByRole("button", { name: "Resume" });
  assert.equal(screen.queryByRole("button", { name: "Resume without an answer" }), null);

  answers["GET /v1/sessions/ses_a/turns"] = () => [200, page([turn])];
  const failed = screen.getByRole("heading", failedRead).closest<HTMLElement>("[role=alert]");
  fireEvent.click(within(failed ?? assert.fail("no error shown")).getByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "Resume without an answer" }, WAIT);
  assert.equal(screen.queryByRole("heading", failedRead), null);
});
