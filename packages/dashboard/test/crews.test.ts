import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, type TestContext, test } from "node:test";
import type { QueryClient } from "@tanstack/react-query";
import type { RouterHistory } from "@tanstack/react-router";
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

const workerSession = (sessionId: string, title: string, tags: string[], failed: boolean): Record<string, unknown> => ({
  sessionId,
  name: "calm river",
  title,
  tenantId: "tnt_a",
  principalId: "prn_a",
  personaId: "prs_a",
  repository: "https://github.com/owner/shop",
  origin: { kind: "Prompt" },
  startedBy: { kind: "Person", principalId: "prn_a" },
  tags,
  harness: "ClaudeCode",
  harnessVersion: "1.0.0",
  boxRetention: "Auto",
  boxMemoryMib: 2048,
  hostId: "hst_a",
  boxId: "box_a",
  lastTurnId: `trn_${sessionId}`,
  lastTurnAt: "2026-12-30T10:00:00Z",
  lastTurnState: failed ? "Failed" : "Completed",
  lastTurn: failed
    ? {
        turnId: `trn_${sessionId}`,
        tenantId: "tnt_a",
        sessionId,
        boxId: "box_a",
        prompt: title,
        lineCount: 1,
        createdAt: 1,
        updatedAt: 2,
        state: "Failed",
        reason: "TurnTimedOut",
        detail: "Timed out",
        failedAt: "2026-12-30T10:00:00Z",
      }
    : {
        turnId: `trn_${sessionId}`,
        tenantId: "tnt_a",
        sessionId,
        boxId: "box_a",
        prompt: title,
        lineCount: 1,
        createdAt: 1,
        updatedAt: 2,
        state: "Completed",
        completedAt: "2026-12-30T10:00:00Z",
      },
  createdAt: 1,
  updatedAt: 2,
  state: "Idle",
});

type Answers = Record<
  string,
  (url: URL, body: string) => [status: number, body: unknown] | Promise<[status: number, body: unknown]>
>;

const open = async (
  t: TestContext,
  path: string,
  answers: Answers,
  live: Partial<Pick<TumpelApi, "followEvents">> = {},
): Promise<{ requests: string[]; history: RouterHistory; client: QueryClient }> => {
  const requests: string[] = [];
  const controlPlane = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const route = `${request.method} ${url.pathname}`;
    let sent = "";
    for await (const chunk of request) sent += chunk;
    requests.push(`${route}${url.search}`);
    const [status, body] = (await answers[route]?.(url, sent)) ?? [
      404,
      { code: "NotFound", title: route, detail: "", fix: "" },
    ];
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const { root, client, history } = renderAppWithClient(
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
  return { requests, history, client };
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
    within(screen.getByRole("article", { name: goal, hidden: true })).getByText("Paused");
  }, WAIT);
});

test("work without crew tags lists no sessions of its own", async (t) => {
  const { requests } = await open(t, "/t/tnt_a/crews/crw_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [
      200,
      page(url.searchParams.get("state") === "Active" ? [{ ...work, crewTags: [] }] : []),
    ],
    "GET /v1/sessions": () => [200, page([])],
  });

  const name = "Work started 3 hr. ago";
  const article = await screen.findByRole("article", { name }, WAIT);
  fireEvent.click(within(article).getByRole("button", { name: `Unfold ${name}` }));
  await within(article).findByRole("button", { name: "Details" }, WAIT);
  const sessionReads = requests.filter((request) => request.startsWith("GET /v1/sessions?"));
  assert.equal(sessionReads.length, 1);
  assert.match(sessionReads[0] ?? "", /failed=true/);
});

test("one tenant failed read decides open cards, cards read sessions only when open, and ended work shows no cached sessions", async (t) => {
  const reportedAt = new Date().toISOString();
  const failedWorker = workerSession("ses_fail", "Timed out worker", ["crew:b"], true);
  const openWorker = workerSession("ses_open", "Running worker", ["crew:a"], false);
  const foldedWork = {
    ...work,
    subscriptionId: "sub_folded",
    goal: "Folded work",
    crewTags: ["crew:a"],
    progress: { title: "Folded work", total: 1, done: 0, blocked: 0, reportedAt },
  };
  const failingWork = {
    ...work,
    subscriptionId: "sub_failing",
    goal: "Failing work",
    crewTags: ["crew:b"],
    progress: { title: "Failing work", total: 1, done: 0, blocked: 0, reportedAt },
  };
  const endedWork = {
    ...foldedWork,
    state: "Ended",
    reason: "GoalMet",
    endedAt: "2026-12-30T10:00:00Z",
  };
  const { requests } = await open(t, "/t/tnt_a/crews/crw_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => {
      const state = url.searchParams.get("state");
      if (state === "Active") return [200, page([foldedWork, failingWork])];
      if (state === "Ended") return [200, page([endedWork])];
      return [200, page([])];
    },
    "GET /v1/subscriptions/sub_failing": () => [200, { ...failingWork, prompt: "Plan" }],
    "GET /v1/subscriptions/sub_folded": () => [200, { ...foldedWork, prompt: "Plan" }],
    "GET /v1/sessions": (url) => {
      const tags = url.searchParams.getAll("tag");
      const failed = url.searchParams.get("failed");
      if (failed === "true") {
        return [200, page(tags.length === 0 || tags.includes("crew:b") ? [failedWorker] : [])];
      }
      return [200, page(tags.includes("crew:a") ? [openWorker] : [])];
    },
  });

  const failingArticle = await screen.findByRole("article", { name: "Failing work" }, WAIT);
  const foldedArticle = screen.getByRole("article", { name: "Folded work" });
  within(failingArticle).getByRole("button", { name: "Fold Failing work", expanded: true });
  within(foldedArticle).getByRole("button", { name: "Unfold Folded work", expanded: false });
  await within(failingArticle).findByRole("link", { name: "Timed out worker" }, WAIT);

  const sessionCalls = () =>
    requests
      .filter((request) => request.startsWith("GET /v1/sessions?"))
      .map((request) => new URL(request.slice("GET ".length), "http://127.0.0.1").searchParams);
  assert.equal(
    sessionCalls().some(
      (params) =>
        params.get("archived") === "false" && params.get("failed") === "true" && params.getAll("tag").length === 0,
    ),
    true,
  );
  assert.equal(
    sessionCalls().some((params) => params.getAll("tag").includes("crew:a")),
    false,
  );

  fireEvent.click(within(foldedArticle).getByRole("button", { name: "Unfold Folded work" }));
  await within(foldedArticle).findByRole("link", { name: /Running worker/ }, WAIT);
  const callsBeforeEnded = sessionCalls().length;

  fireEvent.click(screen.getByRole("button", { name: "Ended" }));
  await screen.findByRole("button", { name: "Ended", pressed: true }, WAIT);
  const endedArticle = await waitFor(() => {
    const article = screen.getByRole("article", { name: "Folded work" });
    within(article).getByText("Ended");
    return article;
  }, WAIT);
  fireEvent.click(within(endedArticle).getByRole("button", { name: "Unfold Folded work" }));
  await within(endedArticle).findByText("The goal was met.", undefined, WAIT);
  assert.equal(within(endedArticle).queryByRole("link", { name: /Running worker/ }), null);
  assert.equal(sessionCalls().length, callsBeforeEnded);
});

test("when the page failed-sessions read fails, one error with Retry shows above the cards and retrying opens matching work in place", async (t) => {
  const reportedAt = new Date().toISOString();
  const failedWorker = workerSession("ses_fail", "Timed out worker", ["crew:a"], true);
  let failSummary = true;
  await open(t, "/t/tnt_a/crews/crw_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [
      200,
      page(
        url.searchParams.get("state") === "Active"
          ? [
              {
                ...work,
                subscriptionId: "sub_1",
                goal: "First work",
                crewTags: ["crew:a"],
                progress: { title: "First work", total: 1, done: 0, blocked: 0, reportedAt },
              },
              {
                ...work,
                subscriptionId: "sub_2",
                goal: "Second work",
                crewTags: ["crew:b"],
                progress: { title: "Second work", total: 1, done: 0, blocked: 0, reportedAt },
              },
            ]
          : [],
      ),
    ],
    "GET /v1/subscriptions/sub_1": () => [
      200,
      { ...work, subscriptionId: "sub_1", goal: "First work", prompt: "Plan" },
    ],
    "GET /v1/sessions": (url) => {
      if (url.searchParams.getAll("tag").length === 0 && failSummary) {
        return [500, { code: "StorageFailed", title: "Failed sessions did not load", detail: "", fix: "" }];
      }
      if (url.searchParams.get("failed") === "true") {
        const tags = url.searchParams.getAll("tag");
        return [200, page(tags.length === 0 || tags.includes("crew:a") ? [failedWorker] : [])];
      }
      return [200, page([])];
    },
  });

  const errorHeading = await screen.findByRole("heading", { name: "Failed sessions did not load" }, WAIT);
  assert.equal(screen.getAllByRole("heading", { name: "Failed sessions did not load" }).length, 1);
  const firstCard = screen.getByRole("article", { name: "First work" });
  within(firstCard).getByRole("button", { name: "Unfold First work", expanded: false });

  failSummary = false;
  const alert = errorHeading.closest<HTMLElement>("[role=alert]");
  fireEvent.click(within(alert ?? assert.fail("no alert")).getByRole("button", { name: "Retry" }));
  await waitFor(() => {
    assert.equal(screen.queryByRole("heading", { name: "Failed sessions did not load" }) === null, true);
    within(firstCard).getByRole("button", { name: "Fold First work", expanded: true });
  }, WAIT);
  assert.equal(firstCard.isConnected, true);
});

test("a linked card not on the loaded page is read by id and shown open, including when it has ended", async (t) => {
  const reportedAt = new Date().toISOString();
  const endedLinked = {
    ...work,
    subscriptionId: "sub_ended_link",
    goal: "Finished goal",
    prompt: "Plan",
    state: "Ended",
    reason: "GoalMet",
    endedAt: reportedAt,
    report: {
      title: "Ended linked work",
      reportedAt,
      tasks: [{ title: "Shipped task", state: "Done" }],
    },
  };
  let scrolls = 0;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {
    scrolls += 1;
  };
  t.after(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  await open(t, "/t/tnt_a/crews/crw_a#sub_ended_link", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": () => [200, page([])],
    "GET /v1/subscriptions/sub_ended_link": () => [200, endedLinked],
  });

  const article = await screen.findByRole("article", { name: "Ended linked work" }, WAIT);
  within(article).getByRole("button", { name: "Fold Ended linked work", expanded: true });
  within(article).getByText("The goal was met.");
  await within(article).findByText("Shipped task", undefined, WAIT);
  await waitFor(() => assert.equal(scrolls, 1), WAIT);
});

test("resuming a linked paused card keeps the page in place and the folds of the reader", async (t) => {
  const paused = { state: "Paused", reason: { kind: "CrewFailing" }, pausedAt: "2026-12-30T10:00:00Z" };
  const other = { ...work, ...paused, subscriptionId: "sub_b", goal: "Other work", crewTags: ["crew:b"] };
  let linked: Record<string, unknown> = { ...work, ...paused, goal: "Linked work" };
  let scrolls = 0;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {
    scrolls += 1;
  };
  t.after(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });
  await open(t, "/t/tnt_a/crews/crw_a#sub_a", {
    "GET /v1/crews": () => [200, page([crew])],
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [
      200,
      page([linked, other].filter(({ state }) => state === url.searchParams.get("state"))),
    ],
    "GET /v1/subscriptions/sub_a": () => [200, { ...linked, prompt: "Plan" }],
    "GET /v1/subscriptions/sub_b": () => [200, { ...other, prompt: "Plan" }],
    "GET /v1/sessions": () => [200, page([])],
    "POST /v1/subscriptions/sub_a/resume": () => {
      linked = { ...work, goal: "Linked work" };
      return [200, { ...linked, prompt: "Plan" }];
    },
  });

  const linkedCard = await screen.findByRole("article", { name: "Linked work", current: true }, WAIT);
  await waitFor(() => assert.equal(scrolls, 1), WAIT);
  const otherCard = screen.getByRole("article", { name: "Other work", current: false });
  fireEvent.click(within(otherCard).getByRole("button", { name: "Fold Other work" }));

  fireEvent.click(within(linkedCard).getByRole("button", { name: "Resume" }));
  await within(linkedCard).findByText("Active", undefined, WAIT);
  assert.equal(linkedCard.isConnected, true);
  within(linkedCard).getByRole("heading", { name: "Linked work" });
  within(linkedCard).getByRole("button", { name: "Fold Linked work", expanded: true });
  within(otherCard).getByRole("button", { name: "Unfold Other work", expanded: false });
  assert.equal(scrolls, 1);

  fireEvent.click(screen.getByRole("link", { name: /Other work/ }));
  await within(otherCard).findByRole("button", { name: "Fold Other work", expanded: true }, WAIT);
  await waitFor(() => assert.equal(scrolls, 2), WAIT);
});

const reportedAbove = { title: "Reported above", reportedAt: "2026-12-30T10:00:00Z" };
for (const { kind, path, fields, report, reads } of [
  {
    kind: "a paused card with a question and a report above the linked card",
    path: "/t/tnt_a/crews/crw_a#sub_a",
    fields: {
      state: "Paused",
      reason: { kind: "ByRequest", message: "Which one first?" },
      pausedAt: "2026-12-30T10:00:00Z",
    },
    report: { ...reportedAbove, tasks: [{ title: "Task above", state: "Open" }] },
    reads: [
      "/v1/events",
      "/v1/sessions failed=false",
      "/v1/sessions failed=true",
      "/v1/sessions/ses_above",
      "/v1/subscriptions/sub_above",
    ],
  },
  {
    kind: "a stopped card without a report above the linked card",
    path: "/t/tnt_a/crews/crw_a#sub_a",
    fields: { state: "Paused", reason: { kind: "CrewFailing" }, pausedAt: "2026-12-30T10:00:00Z" },
    report: undefined,
    reads: ["/v1/sessions failed=false", "/v1/sessions failed=true", "/v1/sessions/ses_above"],
  },
  {
    kind: "a linked ended card with a report",
    path: "/t/tnt_a/crews/crw_a?work=Ended#sub_above",
    fields: { state: "Ended", reason: "GoalMet", endedAt: "2026-12-30T10:00:00Z" },
    report: { ...reportedAbove, tasks: [{ title: "Task above", state: "Done" }] },
    reads: ["/v1/sessions/ses_above", "/v1/subscriptions/sub_above"],
  },
]) {
  for (const held of reads) {
    test(`${kind}: the page lands once, after ${held}`, async (t) => {
      const above = {
        ...work,
        ...fields,
        subscriptionId: "sub_above",
        sessionId: "ses_above",
        goal: "Goal above",
        crewTags: ["crew:above"],
      };
      const progress = report && { ...reportedAbove, total: 1, done: 0, blocked: 0 };
      const linked = { ...work, goal: "Linked work" };
      const release = Promise.withResolvers<void>();
      const readAbove = ({ pathname, search, searchParams }: URL): string | undefined => {
        if (!`${pathname}${search}`.includes("above")) return undefined;
        return pathname === "/v1/sessions" ? `${pathname} failed=${searchParams.get("failed")}` : pathname;
      };
      const answer =
        (body: (url: URL) => unknown) =>
        async (url: URL): Promise<[number, unknown]> => {
          if (readAbove(url) === held) await release.promise;
          return [200, body(url)];
        };
      const readsAtLanding: number[] = [];
      const originalScrollIntoView = Element.prototype.scrollIntoView;
      t.after(() => {
        release.resolve();
        Element.prototype.scrollIntoView = originalScrollIntoView;
      });
      const { requests, client } = await open(t, path, {
        "GET /v1/crews/crw_a": answer(() => crew),
        "GET /v1/subscriptions": answer(({ searchParams }) => {
          const listed = [{ ...above, ...(progress && { progress }) }, linked];
          return page(listed.filter(({ state }) => state === searchParams.get("state")));
        }),
        "GET /v1/subscriptions/sub_a": answer(() => ({ ...linked, prompt: "Plan" })),
        "GET /v1/subscriptions/sub_above": answer(() => ({ ...above, prompt: "Plan", ...(report && { report }) })),
        "GET /v1/sessions": answer(() => page([])),
        "GET /v1/sessions/ses_above": answer(() => workerSession("ses_above", "Foreman above", [], false)),
        "GET /v1/events": answer(() => ({ events: [], lastEventId: 0 })),
      });
      Element.prototype.scrollIntoView = () => {
        readsAtLanding.push(client.isFetching());
      };

      await waitFor(() => {
        assert.ok(requests.some((request) => readAbove(new URL(request.slice(4), "http://a")) === held));
        assert.equal(client.isFetching(), 1);
      }, WAIT);
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual(readsAtLanding, []);
      release.resolve();
      await waitFor(() => assert.deepEqual(readsAtLanding, [0]), WAIT);
      const sent = requests.map((request) => readAbove(new URL(request.slice(4), "http://a")));
      assert.deepEqual([...new Set(sent.filter((read) => read !== undefined))].sort(), reads);

      fireEvent.click(screen.getByRole("button", { name: /^Fold \w+ above$/ }));
      fireEvent.click(await screen.findByRole("button", { name: /^Unfold \w+ above$/ }, WAIT));
      await waitFor(() => assert.equal(client.isFetching(), 0), WAIT);
      assert.equal(readsAtLanding.length, 1);
    });
  }
}

test("a second link reads only the card it opens and lands on it", async (t) => {
  const paused = { state: "Paused", reason: { kind: "CrewFailing" }, pausedAt: "2026-12-30T10:00:00Z" };
  const first = { ...work, ...paused, goal: "First work" };
  const second = { ...first, subscriptionId: "sub_b", sessionId: "ses_b", goal: "Second work", crewTags: ["crew:b"] };
  const third = { ...work, subscriptionId: "sub_c", sessionId: "ses_c", goal: "Third work", crewTags: ["crew:c"] };
  const landings: (string | null | undefined)[] = [];
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element) {
    landings.push(this.querySelector("h3")?.textContent);
  };
  t.after(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });
  const { requests, client } = await open(t, "/t/tnt_a/crews/crw_a#sub_a", {
    "GET /v1/crews": () => [200, page([crew])],
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => [
      200,
      page([first, second, third].filter(({ state }) => state === url.searchParams.get("state"))),
    ],
    "GET /v1/subscriptions/sub_a": () => [200, { ...first, prompt: "Plan" }],
    "GET /v1/subscriptions/sub_c": () => [200, { ...third, prompt: "Plan" }],
    "GET /v1/sessions": () => [200, page([])],
    "GET /v1/sessions/ses_a": () => [200, workerSession("ses_a", "First foreman", [], false)],
    "GET /v1/sessions/ses_c": () => [200, workerSession("ses_c", "Third foreman", [], false)],
  });
  await waitFor(() => {
    assert.deepEqual(landings, ["First work"]);
    assert.equal(client.isFetching(), 0);
  }, WAIT);
  const before = requests.length;

  fireEvent.click(screen.getByRole("link", { name: /^Third work/ }));
  await waitFor(() => {
    assert.deepEqual(landings, ["First work", "Third work"]);
    assert.equal(client.isFetching(), 0);
  }, WAIT);
  const sent = requests.slice(before).map((request) => {
    const { pathname, searchParams } = new URL(request.slice(4), "http://a");
    return [pathname, ...searchParams.getAll("tag"), searchParams.get("failed")].filter(Boolean).join(" ");
  });
  assert.deepEqual(sent.sort(), [
    "/v1/sessions crew:c false",
    "/v1/sessions crew:c true",
    "/v1/sessions/ses_c",
    "/v1/subscriptions/sub_c",
  ]);
});

test("work without a report has the title of the crew list on its card, open, folded and ended", async (t) => {
  const goal = "Every order ships within a day.";
  const untitled = { ...work, spineItem: "https://tracker.example.com/items/7" };
  const ended = { state: "Ended", reason: "GoalMet", endedAt: "2026-12-30T10:00:00Z", subscriptionId: "sub_ended" };
  await open(t, "/t/tnt_a/crews/crw_a", {
    "GET /v1/crews": () => [200, page([crew])],
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": (url) => {
      const state = url.searchParams.get("state");
      if (state === "Active") return [200, page([{ ...untitled, goal }])];
      return [200, page(state === "Ended" ? [{ ...untitled, ...ended }] : [])];
    },
    "GET /v1/sessions": () => [200, page([])],
  });

  await screen.findByRole("link", { name: /^Every order ships within a day\./ }, WAIT);
  const card = await screen.findByRole("article", { name: goal }, WAIT);
  fireEvent.click(within(card).getByRole("button", { name: `Unfold ${goal}` }));
  await within(card).findByRole("link", { name: "Work item on tracker.example.com" }, WAIT);
  within(card).getByRole("heading", { name: goal });

  fireEvent.click(screen.getByRole("button", { name: "Ended" }));
  const name = "Work started 3 hr. ago";
  const endedCard = await screen.findByRole("article", { name }, WAIT);
  fireEvent.click(within(endedCard).getByRole("button", { name: `Unfold ${name}` }));
  await within(endedCard).findByRole("link", { name: "Work item on tracker.example.com" }, WAIT);
  within(endedCard).getByRole("heading", { name });
});

test("a linked card read by id stays in place while Details, Roster and the menu open and close", async (t) => {
  const ended = { state: "Ended", reason: "GoalMet", endedAt: "2026-12-30T10:00:00Z" };
  let scrolls = 0;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {
    scrolls += 1;
  };
  t.after(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });
  const { history } = await open(t, "/t/tnt_a/crews/crw_a#sub_a", {
    "GET /v1/crews/crw_a": () => [200, crew],
    "GET /v1/subscriptions": () => [200, page([])],
    "GET /v1/subscriptions/sub_a": () => [200, { ...work, ...ended, goal: "Linked work", prompt: "Plan" }],
    "GET /v1/sessions": () => [200, page([])],
  });

  const card = (await screen.findByText("The goal was met.", undefined, WAIT)).closest("article");
  assert.ok(card);
  await waitFor(() => assert.equal(scrolls, 1), WAIT);
  fireEvent.click(within(card).getByRole("button", { name: "Details" }));
  const details = await screen.findByRole("dialog", { name: "Work" }, WAIT);
  assert.equal(card.isConnected, true);
  fireEvent.click(within(details).getByRole("button", { name: "Close" }));
  await waitFor(() => assert.equal(screen.queryByRole("dialog") === null, true), WAIT);
  assert.equal(history.location.hash, "");
  assert.equal(card.isConnected, true);

  fireEvent.click(screen.getByRole("button", { name: "Roster" }));
  await screen.findByRole("dialog", { name: "Roster" }, WAIT);
  assert.equal(card.isConnected, true);
  history.go(-3);
  await waitFor(() => {
    assert.equal(screen.queryByRole("dialog") === null, true);
    assert.equal(history.location.hash, "#sub_a");
  }, WAIT);

  fireEvent.click(screen.getByRole("link", { name: "More" }));
  await waitFor(() => assert.equal(history.location.hash, "#more"), WAIT);
  assert.equal(card.isConnected, true);
  history.back();
  await waitFor(() => assert.equal(history.location.hash, "#sub_a"), WAIT);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(card.isConnected, true);
  assert.equal(scrolls, 1);
});

test("a linked card without a report stays in place when its work ends", async (t) => {
  let linked: Record<string, unknown> = { ...work, goal: "Linked work" };
  let scrolls = 0;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {
    scrolls += 1;
  };
  t.after(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });
  const listener = Promise.withResolvers<EventListener>();
  await open(
    t,
    "/t/tnt_a/crews/crw_a#sub_a",
    {
      "GET /v1/crews/crw_a": () => [200, crew],
      "GET /v1/subscriptions": (url) => [200, page(linked.state === url.searchParams.get("state") ? [linked] : [])],
      "GET /v1/subscriptions/sub_a": () => [200, { ...linked, prompt: "Plan" }],
      "GET /v1/sessions": () => [200, page([])],
    },
    {
      followEvents: (events) => {
        listener.resolve(events);
        return { setTranscriptFollows: () => undefined, stop: () => undefined };
      },
    },
  );

  const card = await screen.findByRole("article", { name: "Linked work" }, WAIT);
  await waitFor(() => assert.equal(scrolls, 1), WAIT);
  linked = { ...linked, state: "Ended", reason: "GoalMet", endedAt: "2026-12-30T10:00:00Z" };
  (await listener.promise).onEvent({
    event: "SubscriptionEnded",
    eventId: 1,
    tenantId: "tnt_a",
    subscriptionId: "sub_a",
    sessionId: "ses_a",
    reason: "GoalMet",
    createdAt: 1,
  });

  await within(card).findByText("The goal was met.", undefined, WAIT);
  assert.equal(card.isConnected, true);
  assert.equal(scrolls, 1);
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

test("ending a foreman turn reads the work's report again", async (t) => {
  const reportedAt = new Date().toISOString();
  let progress = { title: "Release v4", total: 2, done: 0, blocked: 0, reportedAt };
  let tasks: { title: string; state: string; note?: string }[] = [
    { title: "Step one", state: "Open" },
    { title: "Step two", state: "Open" },
  ];
  let scrolls = 0;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {
    scrolls += 1;
  };
  t.after(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });
  const listener = Promise.withResolvers<EventListener>();
  await open(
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
  await waitFor(() => assert.equal(scrolls, 1), WAIT);

  progress = { title: "Release v4", total: 2, done: 1, blocked: 0, reportedAt };
  tasks = [
    { title: "Step one", state: "Done" },
    { title: "Step two", state: "Open", note: "In review" },
  ];

  const events = await listener.promise;
  events.onEvent({
    event: "TurnCompleted",
    eventId: 1,
    tenantId: "tnt_a",
    sessionId: "ses_a",
    turnId: "trn_1",
    createdAt: 1,
  });
  await screen.findByText("1 of 2 done", undefined, WAIT);
  await screen.findByText("In review", undefined, WAIT);
  assert.equal(scrolls, 1);
});

test("a turn completion during the first report read refreshes the report after the first read settles", async (t) => {
  const reportedAt = new Date().toISOString();
  const firstReadStarted = Promise.withResolvers<void>();
  const releaseFirstRead = Promise.withResolvers<void>();
  let itemReads = 0;
  const listener = Promise.withResolvers<EventListener>();
  await open(
    t,
    "/t/tnt_a/crews/crw_a#sub_a",
    {
      "GET /v1/crews/crw_a": () => [200, crew],
      "GET /v1/subscriptions": (url) => [
        200,
        page(
          url.searchParams.get("state") === "Active"
            ? [{ ...work, progress: { title: "Release v4", total: 1, done: 0, blocked: 0, reportedAt } }]
            : [],
        ),
      ],
      "GET /v1/subscriptions/sub_a": async () => {
        itemReads += 1;
        if (itemReads === 1) {
          firstReadStarted.resolve();
          await releaseFirstRead.promise;
          return [
            200,
            {
              ...work,
              goal: "Ship release v4.",
              prompt: "Plan",
              report: { title: "Release v4", tasks: [{ title: "Stale task", state: "Open" }], reportedAt },
            },
          ];
        }
        return [
          200,
          {
            ...work,
            goal: "Ship release v4.",
            prompt: "Plan",
            report: { title: "Release v4", tasks: [{ title: "Fresh task", state: "Done" }], reportedAt },
          },
        ];
      },
      "GET /v1/sessions": () => [200, page([])],
    },
    {
      followEvents: (events) => {
        listener.resolve(events);
        return { setTranscriptFollows: () => undefined, stop: () => undefined };
      },
    },
  );

  await firstReadStarted.promise;
  (await listener.promise).onEvent({
    event: "TurnCompleted",
    eventId: 1,
    tenantId: "tnt_a",
    sessionId: "ses_a",
    turnId: "trn_1",
    createdAt: 1,
  });
  releaseFirstRead.resolve();

  await screen.findByText("Fresh task", undefined, WAIT);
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

test("a paused note whose read failed offers a retry and claims no missing answer", async (t) => {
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
  const { requests } = await open(t, "/t/tnt_a/crews/crw_a?work=Paused", answers);

  await screen.findByRole("heading", failedRead, WAIT);
  screen.getByText(question);
  screen.getByRole("button", { name: "Resume" });
  assert.equal(screen.queryByRole("button", { name: "Resume without an answer" }), null);

  answers["GET /v1/sessions/ses_a/turns"] = () => [200, page([turn])];
  const failed = screen.getByRole("heading", failedRead).closest<HTMLElement>("[role=alert]");
  fireEvent.click(within(failed ?? assert.fail("no error shown")).getByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "Resume without an answer" }, WAIT);
  assert.equal(screen.queryByRole("heading", failedRead), null);

  fireEvent.click(screen.getByRole("button", { name: "Answer" }));
  await waitFor(() => assert.ok(requests.includes("GET /v1/sessions/ses_a/view")), WAIT);
  assert.equal(requests.includes("GET /v1/subscriptions/answer"), false);
});
