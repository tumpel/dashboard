import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import type { SessionSummary } from "../api/port";
import { sessionLabel } from "../fleet";
import { fakeApi, never, problem, SESSIONS, StoryApp, tenantPath } from "./harness";
import { QUEUED, QUEUED_FAILED } from "./session-fixtures";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Sessions/SessionList", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Default: Story = { args: { path: tenantPath("/sessions") } };

export const Default390Px: Story = {
  args: { path: tenantPath("/sessions") },
  globals: MOBILE,
};

const OLD = Array.from({ length: 60 }, (_, index) =>
  Object.assign({}, QUEUED, {
    sessionId: `ses_old_${index}`,
    name: `Old session ${index}`,
    createdAt: Date.parse("2026-11-10T10:00:00+01:00") + index * 60_000,
    updatedAt: Date.parse("2026-11-10T10:00:00+01:00") + index * 60_000,
  }),
);
const TODAY = Object.assign({}, QUEUED, {
  sessionId: "ses_today",
  name: "today's fix",
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

export const TodaysSessions: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({
      listSessions: async ({ after }) => {
        const all = [...OLD, TODAY];
        const start = after === undefined ? 0 : all.findIndex((row) => row.sessionId === after) + 1;
        const items = all.slice(start, start + 50);
        return { items, nextCursor: start + 50 < all.length ? (items.at(-1)?.sessionId ?? null) : null };
      },
    }),
  },
};

export const TodaysSessions390Px: Story = {
  args: TodaysSessions.args,
  globals: MOBILE,
};

export const Loading: Story = {
  args: { path: tenantPath("/sessions"), api: fakeApi({ listSessions: never, listHosts: never, listPersonas: never }) },
};

export const Empty: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({ listSessions: async () => ({ items: [], nextCursor: null }) }),
  },
};

export const Empty390Px: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({ listSessions: async () => ({ items: [], nextCursor: null }) }),
  },
  globals: MOBILE,
};

const ListError: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({
      listSessions: () =>
        Promise.reject(
          problem(
            400,
            "InvalidRequest",
            "Sessions did not load",
            "Sessions_list refused the request.",
            "Retry. If it keeps failing, report it with the time shown.",
          ),
        ),
    }),
  },
};

export { ListError as Error };

export const Queued: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({ listSessions: async () => ({ items: [QUEUED, QUEUED_FAILED, ...SESSIONS], nextCursor: null }) }),
  },
};

export const Queued390Px: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({ listSessions: async () => ({ items: [QUEUED, QUEUED_FAILED, ...SESSIONS], nextCursor: null }) }),
  },
  globals: MOBILE,
};

const [FIRST = QUEUED] = SESSIONS;
const failed = (
  sessionId: string,
  title: string,
  reason: "TurnTimedOut" | "HarnessOutOfMemory" | "CreditExhausted",
): SessionSummary =>
  Object.assign({}, FIRST, {
    sessionId,
    title,
    state: "Idle",
    lastTurnState: "Failed",
    lastTurn: { ...QUEUED_FAILED.lastTurn, reason },
  });
const FAILED = [
  failed("ses_time", "Export last year's orders for the accountant", "TurnTimedOut"),
  failed("ses_memory", "Update the guide for taxes", "HarnessOutOfMemory"),
  failed("ses_other", "Shrink the home page images", "CreditExhausted"),
];

export const FailedAndWhy: Story = {
  args: {
    path: tenantPath("/sessions?state=Failed"),
    api: fakeApi({
      listSessions: async (query) => ({ items: query.failed === true ? FAILED : SESSIONS, nextCursor: null }),
    }),
  },
};
export const FailedAndWhy390Px: Story = { args: FailedAndWhy.args, globals: MOBILE };

export const FoundByTitle: Story = {
  args: {
    path: tenantPath("/sessions?q=retry"),
    api: fakeApi({
      listSessions: async ({ search = "" }) => ({
        items: SESSIONS.filter((session) => sessionLabel(session).toLowerCase().includes(search)),
        nextCursor: null,
      }),
    }),
  },
};
export const FoundByTitle390Px: Story = { args: FoundByTitle.args, globals: MOBILE };

const TAGGED = SESSIONS.map((session, index) =>
  index === 0
    ? { ...session, tags: ["release"] }
    : index === 1
      ? { ...session, tags: ["release", "nightly"] }
      : session,
);

export const FilteredByTag: Story = {
  args: {
    path: tenantPath("/sessions?tag=release"),
    api: fakeApi({
      listSessions: async (query) => {
        const wanted = query.tag ?? [];
        return {
          items: TAGGED.filter((session) => wanted.every((tag) => session.tags.includes(tag))),
          nextCursor: null,
        };
      },
    }),
  },
};

export const FilteredByTag390Px: Story = {
  args: FilteredByTag.args,
  globals: MOBILE,
};

export const ArchiveMixedSelection: Story = {
  args: {
    path: tenantPath("/sessions"),
    api: fakeApi({
      listSessions: async () => ({
        items: [QUEUED, ...SESSIONS.filter((session) => session.sessionId === "ses_6")],
        nextCursor: null,
      }),
    }),
  },
  play: async () => {
    const page = within(document.body);
    await userEvent.click(await page.findByRole("button", { name: "Select sessions to archive" }));
    await userEvent.click(await page.findByRole("checkbox", { name: "Select ses_queued" }));
    await userEvent.click(page.getByRole("checkbox", { name: "Select ses_6" }));
    await userEvent.click(page.getByRole("button", { name: "Archive selected" }));
    await page.findByRole("dialog");
  },
};
