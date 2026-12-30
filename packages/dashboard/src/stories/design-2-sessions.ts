import type { Subscription, Turn } from "../api/port";
import type { DeliveredEvent } from "../delivered-events";
import type { Caller, ToolDetail } from "../preview-contract";
import {
  at,
  calls,
  type DesignSession,
  designed,
  isoAt,
  type Part,
  says,
  type TurnTranscript,
  turn,
} from "./session-page-fixtures";

const SHOP = "owner/shop";
const DOCS = "owner/docs-site";
const STOCK = "owner/stock-api";
const HOUR = 60;
const DAY = 24 * HOUR;
const PULL = (number: number, repo = SHOP): string => `https://github.com/${repo}/pull/${number}`;
const ISSUE = (number: number, repo = SHOP): string => `https://github.com/${repo}/issues/${number}`;

type Ended = { text?: string; failed?: boolean; isCut?: boolean };

const call = (tool: string, argument: string, detail: Omit<ToolDetail, "outcome">, ended: Ended | null): Part => ({
  ...calls(tool, argument),
  ...detail,
  ...(ended !== null && {
    outcome: {
      failed: ended.failed ?? false,
      isCut: ended.isCut ?? false,
      text: ended.failed ? ended.text : undefined,
    },
    result: ended.text ?? "",
  }),
});
const sh = (description: string, command: string, text = "", ended: Ended = {}): Part =>
  call("Bash", command, { description, argumentName: "command" }, { text, ...ended });
const bare = (command: string, text = ""): Part => call("Bash", command, { argumentName: "command" }, { text });
const read = (path: string, text = '   1  import { formatDay } from "@shop/dates";\n   2  ...'): Part =>
  call("Read", `/root/workspace/${path}`, { argumentName: "file_path" }, { text });
const edit = (path: string): Part =>
  call("Edit", `/root/workspace/${path}`, { argumentName: "file_path" }, { text: "The file has been updated." });
const grep = (pattern: string, text: string): Part => call("Grep", pattern, { argumentName: "pattern" }, { text });
const tumpel = (tool: string, argument: string, text: string): Part =>
  call(`mcp__tumpel__tumpel_${tool}`, argument, { argumentName: "title" }, { text });

const raw = (command: string, text = "", ended: Ended = {}): Part =>
  call("command", `/bin/bash -lc ${JSON.stringify(command)}`, {}, { text, ...ended });
const changed = (...paths: string[]): Part =>
  call("file_change", paths.map((path) => `update ${path}`).join(", "), {}, { text: "" });

const answerOf = (parts: Part[], first: number): number | undefined => {
  const last = parts.findLastIndex(({ kind }) => kind === "ToolCall");
  const answer = parts.findIndex(({ kind }, index) => index > last && kind === "Text");
  return answer === -1 ? undefined : first + answer;
};

const withWork = (built: TurnTranscript, parts: Part[]): TurnTranscript => {
  const outcomes = parts.flatMap((part) => (part.kind === "ToolCall" ? [part] : []));
  const work = {
    startedAt: new Date(built.turn.createdAt).toISOString(),
    endedAt: new Date(built.turn.updatedAt).toISOString(),
    toolCalls: outcomes.length,
    failedToolCalls: outcomes.filter((part) => "outcome" in part && JSON.stringify(part.outcome).includes("true"))
      .length,
    answerLineSeq: answerOf(parts, built.lines[0]?.lineSeq ?? 0),
  };
  return { ...built, turn: { ...built.turn, ...{ work } } };
};

const done = (...input: Parameters<typeof turn>): TurnTranscript => withWork(turn(...input), input[5]);

const cancelled = (built: TurnTranscript, by: Caller | undefined): TurnTranscript => ({
  ...built,
  turn: {
    ...built.turn,
    ...(by !== undefined && { cancelledBy: by }),
    state: "Failed",
    reason: "Cancelled",
    detail: "A person cancelled this turn.",
    failedAt: new Date(built.turn.updatedAt).toISOString(),
  },
});

const folded = (built: TurnTranscript, foldedInto: string): TurnTranscript => ({
  ...built,
  turn: {
    ...built.turn,
    ...{ foldedInto },
    state: "Failed",
    reason: "Cancelled",
    detail: `This prompt was folded into turn ${foldedInto}, which runs it with the prompts queued beside it.`,
    failedAt: new Date(built.turn.updatedAt).toISOString(),
  },
});

const titled = (title: string, session: DesignSession): DesignSession => ({
  ...session,
  session: { ...session.session, ...{ title } },
});

const woken = (subscriptionId: string, events: Omit<DeliveredEvent, "eventId">[]): Turn["sender"] => ({
  kind: "Subscription",
  subscriptionId,
  ...{ events: events.map((event, index) => ({ ...event, eventId: 7000 + index })) },
});

const FROM_FOREMAN = { kind: "Turn" as const, sessionId: "ses_foreman_release", turnId: "trn_ses_foreman_release_1" };

const COUPON_BRIEF = `Checkout refuses a coupon when a customer types it with a capital letter. Find out why, fix it, and make sure it can't come back.

## What customers see

1. A customer opens the checkout and types \`Autumn10\`.
2. The page says **"This coupon does not exist"**.
3. The same customer types \`autumn10\` and gets the discount.

The help desk had 41 questions about this last week. Most customers give up on the second try.

## What we know

- The coupon is stored as the shop owner typed it, so some have capitals and some don't.
- The checkout compares the two texts letter by letter.
- The stock service has its own copy of that check, in \`owner/stock-api\`.
- The newsletter prints every coupon in capitals.

## What it must do

- A coupon works in any mix of small letters and capitals, on the checkout, in the app and through the public API.
- A coupon that a shop owner made before this change keeps working.
- Two coupons that differ only in capitals can no longer exist. Tell me about any that exist today, and don't merge them yourself.
- Spaces before and after the code are ignored.

## What it must not do

- Don't change how a coupon is shown to the shop owner. They see it the way they typed it.
- Don't add a second table.
- Don't touch gift cards. They look alike, but their codes are secret and must match exactly.

## How to check it

| Typed | Stored | Must |
| --- | --- | --- |
| \`AUTUMN10\` | \`autumn10\` | work |
| \`Autumn10 \` | \`autumn10\` | work |
| \`autumn 10\` | \`autumn10\` | be refused |
| \`AUTUMN10\` | \`Autumn10\` | work |

Write a test for each row. Run the whole checkout suite, and the suite of the stock service as well. Open one pull request for each repository and link them to each other. Ask before you change anything in the live database.`;

const COUPON_ANSWER = `A coupon now works in any mix of capitals and small letters, on the checkout, in the app and through the API.

**Why it failed.** The checkout compared the typed code with the stored one letter by letter. It now looks the code up in one place, for every caller:

\`\`\`ts
export const couponKey = (typed: string): string => typed.trim().toLowerCase();

export const findCoupon = (typed: string) =>
  db.selectFrom("coupons").where("key", "=", couponKey(typed)).selectAll().executeTakeFirst();
\`\`\`

| Typed | Stored | Result |
| --- | --- | --- |
| \`AUTUMN10\` | \`autumn10\` | 10% off |
| \`Autumn10 \` | \`autumn10\` | 10% off |
| \`autumn 10\` | \`autumn10\` | refused |
| \`AUTUMN10\` | \`Autumn10\` | 10% off |

Both pull requests are open and their checks pass:

- [Shop: look coupons up without capitals](${PULL(431)})
- [Stock service: use the same check](${PULL(88, STOCK)})

**One thing for you.** Two coupons differ only in capitals: \`SPRING\` gives 15% and \`Spring\` gives 20%. Which one stays?`;

const PACKAGES = [
  "cart",
  "checkout",
  "coupons",
  "orders",
  "refunds",
  "search",
  "stock",
  "accounts",
  "emails",
  "reports",
];

const couponWork = (): Part[] => [
  says(
    "I start with the place where the checkout reads a coupon, then I look for every other place that does the same.",
  ),
  grep("couponCode", "Found 34 files"),
  read("packages/checkout/src/apply-coupon.ts"),
  read("packages/checkout/src/apply-coupon.test.ts"),
  sh(
    "Find who calls the coupon check",
    'cd /root/workspace && rg -n "applyCoupon\\(|findCoupon\\(" packages apps --glob "!**/*.test.ts"',
    "packages/checkout/src/total.ts:48\npackages/app/src/basket.tsx:112\napps/api/src/routes/coupons.ts:31",
  ),
  ...PACKAGES.flatMap((name) => [
    read(`packages/${name}/src/index.ts`),
    read(`packages/${name}/src/coupons/use-coupon.ts`),
  ]),
  sh(
    "List coupons that differ only in capitals",
    'cd /root/workspace && npm run db:read -- "select lower(code), count(*) from coupons group by 1 having count(*) > 1"',
    "lower   | count\nspring  | 2\n(1 row)",
  ),
  ...PACKAGES.map((name) => read(`packages/${name}/src/coupons/use-coupon.test.ts`)),
  read("packages/database/schema.sql"),
  says(
    "Three places compare the code on their own. I bring them together in one function first, then I write the four tests from your table.",
  ),
  ...PACKAGES.map((name) => edit(`packages/${name}/src/coupons/use-coupon.ts`)),
  edit("packages/coupons/src/coupon-key.ts"),
  edit("packages/coupons/src/coupon-key.test.ts"),
  sh(
    "Run the coupon tests",
    "cd /root/workspace && npm test --workspace packages/coupons -- --reporter=dot",
    "4 tests failed\n  AUTUMN10 finds autumn10\n    expected 200, got 404\n  no such column: coupons.key",
    { failed: true },
  ),
  says("The new column isn't in the test database yet. I add the migration and run the tests again."),
  edit("packages/database/migrations/0142_coupon_key.sql"),
  sh(
    "Apply the migration to the test database",
    "cd /root/workspace && npm run db:migrate -- --env test",
    "Applied 0142_coupon_key.sql in 38 ms",
  ),
  sh(
    "Run the coupon tests",
    "cd /root/workspace && npm test --workspace packages/coupons -- --reporter=dot",
    "12 tests passed in 1.9 s",
  ),
  ...PACKAGES.flatMap((name) => [
    sh(
      `Run the tests of ${name}`,
      `cd /root/workspace && npm test --workspace packages/${name} -- --reporter=dot`,
      "All tests passed",
    ),
    sh(`Check the types of ${name}`, `cd /root/workspace && npx tsc --noEmit --project packages/${name}/tsconfig.json`),
  ]),
  sh(
    "Run the whole checkout suite in a browser",
    "cd /root/workspace && npx playwright test apps/web/e2e/checkout --workers=4 --reporter=line",
    "1 failed\n  checkout.spec.ts:212 gift card codes must match exactly\n  Expected: refused\n  Received: accepted",
    { failed: true, isCut: true },
  ),
  says("Good catch by the suite: gift cards used the same helper. They keep their exact check."),
  read("packages/checkout/src/gift-card.ts"),
  edit("packages/checkout/src/gift-card.ts"),
  sh(
    "Run the whole checkout suite again",
    "cd /root/workspace && npx playwright test apps/web/e2e/checkout --workers=4 --reporter=line",
    "64 passed (2.1m)",
  ),
  sh(
    "Get the stock service",
    "git clone --depth 1 https://github.com/owner/stock-api /root/stock-api",
    "Cloning into '/root/stock-api'...",
  ),
  ...["src/coupons/check.ts", "src/coupons/check.test.ts", "src/routes/reserve.ts", "src/routes/release.ts"].flatMap(
    (path) => [
      call("Read", `/root/stock-api/${path}`, { argumentName: "file_path" }, { text: "   1  ..." }),
      call("Edit", `/root/stock-api/${path}`, { argumentName: "file_path" }, { text: "The file has been updated." }),
    ],
  ),
  sh(
    "Run the tests of the stock service",
    "cd /root/stock-api && npm ci && npm test",
    "npm error code E401\nnpm error Unable to authenticate, your token is missing the scope read:packages",
    { failed: true },
  ),
  sh(
    "Install from the lock file without the private package",
    "cd /root/stock-api && npm ci --omit=optional",
    "added 412 packages in 9 s",
  ),
  sh("Run the tests of the stock service again", "cd /root/stock-api && npm test", "118 tests passed"),
  ...PACKAGES.slice(0, 9).map((name) =>
    bare(`cd /root/workspace && npx biome check packages/${name}`, "Checked 41 files. No fixes needed."),
  ),
  sh(
    "Push both branches",
    "cd /root/workspace && git push -u origin coupon-capitals && git -C /root/stock-api push -u origin coupon-capitals",
    "branch 'coupon-capitals' set up to track 'origin/coupon-capitals'.",
  ),
  sh(
    "Open the pull request for the shop",
    'cd /root/workspace && gh pr create --title "Look coupons up without capitals" --body-file /tmp/shop.md',
    PULL(431),
  ),
  sh(
    "Open the pull request for the stock service",
    'cd /root/stock-api && gh pr create --title "Use the same coupon check" --body-file /tmp/stock.md',
    PULL(88, STOCK),
  ),
  sh("Wait for the checks", "gh pr checks 431 --watch --repo owner/shop", "All checks were successful"),
  says(COUPON_ANSWER),
];

const COUPON = titled(
  "Checkout refuses a coupon with a capital letter",
  designed(
    {
      sessionId: "ses_coupon",
      name: "Quiet Heron",
      state: "Idle",
      repo: SHOP,
      ago: 6,
      startedAgo: 3 * HOUR,
      spineItem: ISSUE(398),
    },
    [
      done("ses_coupon", 0, COUPON_BRIEF, 2 * HOUR + 14, 115, couponWork()),
      done(
        "ses_coupon",
        1,
        "Keep `SPRING`. Tell the owner of `Spring` that theirs stops at the end of the month.",
        14,
        8,
        [
          sh(
            "Find who made the coupon",
            "cd /root/workspace && npm run db:read -- \"select shop_id from coupons where code = 'Spring'\"",
            "shop_id\n2291",
          ),
          edit("packages/emails/src/coupon-ends.md"),
          sh(
            "Check the text of the mail",
            "cd /root/workspace && npm test --workspace packages/emails",
            "31 tests passed",
          ),
          says(
            "`SPRING` stays. The mail to the shop is in the pull request and goes out when it merges:\n\n> Your coupon Spring stops on 30 November. Customers can use SPRING from then on.",
          ),
        ],
      ),
    ],
  ),
);

const DATES_PROMPT = `Move every date in the shop to the new date library.

- Work package by package, smallest first.
- A date must look the same to the customer as it does today, in every language.
- Leave the reports for last. They need the time zone of the shop, and the old library guessed it.`;

const DATE_FILES = [
  "packages/orders/src/order-row.tsx",
  "packages/orders/src/delivery-window.ts",
  "packages/orders/src/invoice/due-date.ts",
  "packages/accounts/src/last-seen.tsx",
  "packages/emails/src/templates/order-shipped.tsx",
  "packages/emails/src/templates/order-delayed.tsx",
  "packages/search/src/filters/date-range-filter.tsx",
  "packages/refunds/src/refund-deadline.ts",
];

const datesWork = (): Part[] => [
  says(
    "There are 63 files that use the old library. I begin with the smallest package and check each one before I go on.",
  ),
  sh(
    "Count the files that use the old library",
    "cd /root/workspace && rg -l \"from 'old-dates'\" packages apps | wc -l",
    "63",
  ),
  ...DATE_FILES.flatMap((path) => [read(path), edit(path)]),
  sh("Run the tests of orders", "cd /root/workspace && npm test --workspace packages/orders", "88 tests passed"),
  sh(
    "Compare every date on screen with the old one",
    "cd /root/workspace && node scripts/compare-dates.mjs --languages all --packages orders,accounts,emails,search,refunds",
    "2 differences\n  de  15.11.2026  was 15.11.26\n  ja  2026年11月15日  was 2026/11/15",
    { failed: true },
  ),
  says(
    "Two languages show a longer year than before. I set the short form for German and Japanese, so nothing changes for the customer.",
  ),
  read("packages/dates/src/formats.ts"),
  edit("packages/dates/src/formats.ts"),
  sh(
    "Compare every date on screen again",
    "cd /root/workspace && node scripts/compare-dates.mjs --languages all --packages orders,accounts,emails,search,refunds",
    "No differences in 24 languages",
  ),
  says(
    "Orders, accounts, emails, search and refunds are done, and every date looks the same as before. Now the calendar in the checkout.",
  ),
  read("packages/checkout/src/calendar/delivery-calendar.tsx"),
  read("packages/checkout/src/calendar/closed-days.ts"),
  edit("packages/checkout/src/calendar/delivery-calendar.tsx"),
];

const datesRunning = (): TurnTranscript => {
  const parts = [
    ...datesWork(),
    call(
      "Bash",
      "cd /root/workspace && npx playwright test apps/web/e2e/checkout/delivery-date.spec.ts --project=phone --repeat-each=5",
      { argumentName: "command", description: "Try the calendar five times on a phone" },
      null,
    ),
  ];
  return turn(
    "ses_dates",
    1,
    "Go on with the next packages. Tell me when only the reports are left.",
    47,
    46.5,
    parts,
    {
      end: { state: "Running" },
      steers: [{ prompt: "Skip the old admin pages. We delete them next week.", ago: 21 }],
    },
  );
};

const DATES = titled(
  "Move every date in the shop to the new date library",
  designed(
    {
      sessionId: "ses_dates",
      name: "Brave Lantern",
      state: "Running",
      repo: SHOP,
      ago: 0,
      startedAgo: 4 * HOUR,
      spineItem: PULL(412),
      startedBy: FROM_FOREMAN,
      tags: ["crew:release-4"],
    },
    [
      done(
        "ses_dates",
        0,
        DATES_PROMPT,
        4 * HOUR,
        32,
        [
          ...datesWork().slice(0, 14),
          says(
            "The two smallest packages use the new library: `dates` and `locale`. Their tests pass and every date looks the same as before. [The pull request](https://github.com/owner/shop/pull/412) is a draft until all packages are done.",
          ),
        ],
        { sender: FROM_FOREMAN },
      ),
      datesRunning(),
    ],
    {
      upcoming: [
        says("The calendar works on a phone, five times out of five. Next are the closed days of each shop."),
        edit("packages/checkout/src/calendar/closed-days.ts"),
        sh(
          "Run the tests of the checkout",
          "cd /root/workspace && npm test --workspace packages/checkout",
          "203 tests passed",
        ),
        read("packages/stock/src/restock-date.ts"),
        edit("packages/stock/src/restock-date.ts"),
        sh("Run the tests of stock", "cd /root/workspace && npm test --workspace packages/stock", "57 tests passed"),
        says("Only the reports are left. I read how they pick the time zone before I change anything."),
        read("packages/reports/src/time-zone.ts"),
      ],
    },
  ),
);

const RELEASE_GOAL =
  "Version 4 of the shop is live: every issue of the release is closed, all checks pass, the notes are published and the first hour after the release shows no new errors.";
const RELEASE_PLAN = `You lead the release of version 4 of the shop.

1. List the open issues of the release and put them in order.
2. Give each issue to a builder session with its own branch. Never start more than three at the same time.
3. Send each pull request to the reviewer. Merge it when the review and the checks pass.
4. Move the dates to the new library before the reports, because the reports depend on them.
5. When a builder fails twice on the same thing, stop it and look at the log yourself.
6. Have the release notes written from the merged pull requests, in plain words a shop owner understands.
7. Publish version 4 to the test shop first. Leave it there for one hour.
8. Publish it to everyone, then watch the errors for one hour.

Ask before you change a price, a payment or anything a customer can lose money on.

An event of your crew woke you. Look at what changed, do the next step, report your tasks and end your turn.`;

const PAID_PLAN =
  "Find every order that was paid twice, pay it back and stop it from happening again. Ask before you pay anything back.";

const planOf = (plan: string, events: string): string => `${plan}\n\nEvents:\n${events}`;

const workOf = (
  subscriptionId: string,
  sessionId: string,
  goal: string,
  prompt: string,
  crewTag: string,
  startedAgo: number,
  endsIn: number,
  spineItem?: string,
  crewId = "crw_shop",
) => ({
  subscriptionId,
  tenantId: "tnt_placeholder01",
  sessionId,
  crewId,
  goal,
  prompt,
  events: ["TurnCompleted" as const, "QuestionAsked" as const],
  crewTags: [crewTag],
  ...(spineItem !== undefined && { spineItem }),
  expiresAt: isoAt(-endsIn),
  cursorEventId: 0,
  crewFailuresInARow: 0,
  deliveryFailuresInARow: 0,
  createdAt: at(startedAgo),
  updatedAt: at(3),
});

export const RELEASE_WORK: Subscription = {
  ...workOf(
    "sub_release",
    "ses_foreman_release",
    RELEASE_GOAL,
    RELEASE_PLAN,
    "crew:release-4",
    27 * HOUR,
    2 * DAY,
    ISSUE(380),
  ),
  state: "Active",
};

export const PAID_QUESTION =
  "I found 17 orders that were paid twice, for 1,204 euro in total. Do I pay all of them back now, or do you want to see the list first?";

export const PAID_WORK: Subscription = {
  ...workOf(
    "sub_paid",
    "ses_foreman_paid",
    "Nobody has paid twice for one order, and it can't happen again.",
    PAID_PLAN,
    "crew:paid-twice",
    9 * HOUR,
    DAY,
    "https://tracker.example.com/items/2291",
  ),
  state: "Paused",
  reason: {
    kind: "ByRequest",
    message: PAID_QUESTION,
  },
  pausedAt: isoAt(35),
};

export const GUIDES_WORK: Subscription = {
  ...workOf(
    "sub_guides",
    "ses_foreman_guides",
    "Every guide matches the new settings pages, with a fresh picture for each step. A reader who follows a guide never lands on a page that no longer exists.",
    "1. List the guides that show a settings page.\n2. Give each guide to a writer session.",
    "crew:guides",
    2 * DAY,
    3 * DAY,
    ISSUE(57, DOCS),
    "crw_docs",
  ),
  state: "Paused",
  reason: { kind: "CrewFailing" },
  pausedAt: isoAt(3 * HOUR),
};

const RELEASE_FOREMAN = titled(
  "Release version 4 of the shop",
  designed(
    {
      sessionId: "ses_foreman_release",
      name: "Copper Falcon",
      personaId: "prs_foreman",
      state: "Idle",
      repo: SHOP,
      ago: 4,
      startedAgo: 27 * HOUR,
      spineItem: ISSUE(380),
      tags: ["foreman"],
    },
    [
      done("ses_foreman_release", 0, "Release version 4 of the shop. The plan is in your subscription.", 27 * HOUR, 9, [
        sh(
          "List the open issues of the release",
          'gh issue list --repo owner/shop --milestone "Version 4" --json number,title',
          "7 issues",
        ),
        tumpel("session_start", "Move every date in the shop to the new date library", "ses_dates"),
        tumpel("session_start", "Remember the basket for thirty days", "ses_basket"),
        tumpel("subscription_report", "Release version 4 of the shop", "Reported 7 tasks"),
        says(
          "Seven issues are left. Two builders are on their way: one for the dates and one for the basket. I start the next when one of them is done.",
        ),
      ]),
      done(
        "ses_foreman_release",
        1,
        planOf(RELEASE_PLAN, '{"event":"TurnCompleted","sessionId":"ses_basket","turnId":"trn_ses_basket_0"}'),
        5 * HOUR,
        6,
        [
          sh(
            "Read the review",
            "gh pr view 409 --repo owner/shop --json reviews,statusCheckRollup",
            "Approved, all checks passed",
          ),
          sh("Merge the basket", "gh pr merge 409 --squash --repo owner/shop", "Merged pull request #409"),
          tumpel("subscription_report", "Release version 4 of the shop", "Reported 7 tasks"),
          says(
            "The basket is merged: a customer who comes back within thirty days finds it as they left it. Three of the seven are done.",
          ),
        ],
        {
          sender: woken("sub_release", [
            { event: "TurnCompleted", sessionId: "ses_basket", turnId: "trn_ses_basket_0" },
          ]),
        },
      ),
      done(
        "ses_foreman_release",
        2,
        planOf(
          RELEASE_PLAN,
          '{"event":"TurnFailed","sessionId":"ses_pages","turnId":"trn_ses_pages_1"}\n{"event":"TurnCompleted","sessionId":"ses_dates","turnId":"trn_ses_dates_0"}\n{"event":"QuestionAsked","sessionId":"ses_notes","turnId":"trn_ses_notes_0"}',
        ),
        12,
        8,
        [
          tumpel("transcript_read", "ses_pages", "The turn ran out of time while it built the search index"),
          sh(
            "See how long the index takes to build",
            "gh run view 7718 --repo owner/shop --log | rg 'index built'",
            "index built in 41m 12s",
          ),
          tumpel("subscription_report", "Release version 4 of the shop", "Reported 7 tasks"),
          says(
            "Three things changed:\n\n- **The product list** is stuck. Its turn ran out of time because the search index takes 41 minutes to build. I split it in two and send the first half.\n- **The dates** are half done and go on.\n- **The release notes** wait for your answer: do shop owners get the notes by mail as well?\n\nThree of the seven are done. The rest follows today if the index is no problem.",
          ),
        ],
        {
          sender: woken("sub_release", [
            { event: "TurnFailed", sessionId: "ses_pages", turnId: "trn_ses_pages_1" },
            { event: "TurnCompleted", sessionId: "ses_dates", turnId: "trn_ses_dates_0" },
            { event: "QuestionAsked", sessionId: "ses_notes", turnId: "trn_ses_notes_0" },
          ]),
        },
      ),
    ],
    { details: { subscription: RELEASE_WORK } },
  ),
);

const PAID_FOREMAN = titled(
  "Pay back orders that were paid twice",
  designed(
    {
      sessionId: "ses_foreman_paid",
      name: "Silver Badger",
      personaId: "prs_foreman",
      state: "Suspended",
      repo: SHOP,
      ago: 35,
      startedAgo: 9 * HOUR,
      spineItem: "https://tracker.example.com/items/2291",
      tags: ["foreman"],
    },
    [
      done(
        "ses_foreman_paid",
        0,
        "Find every order that was paid twice and pay it back. The plan is in your subscription.",
        9 * HOUR,
        22,
        [
          tumpel("session_start", "Find the orders that were paid twice", "ses_twice"),
          says("One session looks for the orders. I ask you before anything is paid back."),
        ],
      ),
      done(
        "ses_foreman_paid",
        1,
        planOf(PAID_PLAN, '{"event":"TurnCompleted","sessionId":"ses_twice","turnId":"trn_ses_twice_0"}'),
        41,
        6,
        [
          tumpel("transcript_read", "ses_twice", "17 orders, 1,204 euro"),
          tumpel("subscription_pause", "I found 17 orders that were paid twice", "Paused"),
          says(
            "There are 17 orders that were paid twice, for 1,204 euro in total. I paused the work until you say how to go on.",
          ),
        ],
        { sender: woken("sub_paid", [{ event: "TurnCompleted", sessionId: "ses_twice", turnId: "trn_ses_twice_0" }]) },
      ),
    ],
    { details: { subscription: PAID_WORK } },
  ),
);

const PAGES = titled(
  "Load the product list in pages",
  designed(
    {
      sessionId: "ses_pages",
      name: "Gentle Anvil",
      state: "Idle",
      repo: SHOP,
      ago: 13,
      startedAgo: 3 * HOUR,
      spineItem: ISSUE(391),
      startedBy: FROM_FOREMAN,
      tags: ["crew:release-4"],
    },
    [
      done(
        "ses_pages",
        0,
        "The product list loads all 40,000 products at once. Load it in pages of 50.",
        3 * HOUR,
        24,
        [
          read("apps/web/src/products/product-list.tsx"),
          edit("apps/web/src/products/product-list.tsx"),
          sh(
            "Run the tests of the product list",
            "cd /root/workspace && npm test --workspace apps/web -- products",
            "19 tests passed",
          ),
          says(
            "The list loads 50 products at a time and gets the next 50 when you scroll. The search still reads all products, so I do that next.",
          ),
        ],
        { sender: FROM_FOREMAN },
      ),
      withWork(
        turn(
          "ses_pages",
          1,
          "Now the search. It must give the first page within one second.",
          74,
          60,
          [
            read("packages/search/src/index/build-index.ts"),
            read("packages/search/src/index/query.ts"),
            edit("packages/search/src/index/query.ts"),
            sh(
              "Build the index for all products",
              "cd /root/workspace && npm run search:build -- --products all",
              "Indexed 11,200 of 40,000 products\nStill running after 10 minutes",
              { failed: true },
            ),
            says("The index is slow to build. I try it with four workers."),
            edit("packages/search/src/index/build-index.ts"),
            call(
              "Bash",
              "cd /root/workspace && npm run search:build -- --products all --workers 4",
              { argumentName: "command", description: "Build the index with four workers" },
              null,
            ),
          ],
          {
            end: { state: "Failed", reason: "TurnTimedOut", detail: "The turn reached its limit of 60 minutes." },
            sender: FROM_FOREMAN,
          },
        ),
        [
          calls("Read", ""),
          calls("Read", ""),
          calls("Edit", ""),
          sh("", "", "", { failed: true }),
          calls("Edit", ""),
          calls("Bash", ""),
        ],
      ),
    ],
  ),
);

const DELIVERY = titled(
  "Show the delivery date on the order page",
  designed({ sessionId: "ses_waiting", name: "Merry Compass", state: "Running", repo: SHOP, ago: 1, startedAgo: 50 }, [
    done("ses_waiting", 0, "Show the delivery date on the order page, under the price.", 50, 11, [
      read("apps/web/src/order/order-summary.tsx"),
      edit("apps/web/src/order/order-summary.tsx"),
      sh(
        "Run the tests of the order page",
        "cd /root/workspace && npm test --workspace apps/web -- order",
        "44 tests passed",
      ),
      says(
        "The order page shows the delivery date under the price, such as **Tuesday 17 November**. When we don't know it yet, it says *We mail you the date*.",
      ),
    ]),
    turn(
      "ses_waiting",
      1,
      "Put it in the confirmation mail too.",
      6,
      5,
      [
        read("packages/emails/src/templates/order-confirmed.tsx"),
        edit("packages/emails/src/templates/order-confirmed.tsx"),
        call(
          "Bash",
          "cd /root/workspace && npm run mail:preview -- order-confirmed --languages en,nl,de",
          { argumentName: "command", description: "Draw the mail in three languages" },
          null,
        ),
      ],
      { end: { state: "Running" } },
    ),
    turn("ses_waiting", 2, "After that, add it to the PDF invoice.", 2, 1, [], { end: { state: "Offered" } }),
  ]),
);

const IMAGES = titled(
  "Shrink the images on the home page",
  designed(
    { sessionId: "ses_images", name: "Lucky Harbor", state: "Idle", repo: SHOP, ago: 25, startedAgo: 5 * HOUR },
    [
      cancelled(
        turn("ses_images", 0, "Shrink the images on the home page.", 5 * HOUR, 4, [
          read("apps/web/src/home/hero.tsx"),
          says("I look at the biggest one first."),
        ]),
        undefined,
      ),
      cancelled(
        done("ses_images", 1, "Shrink the images on the home page. Keep the originals.", 2 * HOUR, 9, [
          read("apps/web/src/home/hero.tsx"),
          sh(
            "List the images by size",
            "cd /root/workspace && du -h apps/web/public/home/* | sort -rh | head",
            "3.8M hero.png\n2.1M autumn.png",
          ),
        ]),
        FROM_FOREMAN,
      ),
      cancelled(
        done("ses_images", 2, "Shrink the images on the home page, but leave the logo alone.", 31, 6, [
          sh(
            "List the images by size",
            "cd /root/workspace && du -h apps/web/public/home/* | sort -rh | head",
            "3.8M hero.png\n2.1M autumn.png",
          ),
          says("The logo is already small. The two big ones are photos, so I turn them into a lighter format."),
          sh(
            "Make lighter copies of the photos",
            "cd /root/workspace && node scripts/shrink.mjs apps/web/public/home/hero.png apps/web/public/home/autumn.png --format avif --quality 60",
            "hero.avif 212K\nautumn.avif 148K",
          ),
        ]),
        { kind: "Person", principalId: "prn_placeholder01" },
      ),
    ],
  ),
);

const SLIPS_PRINT = "packages/printing/src/packing-slip.tsx";
const SLIPS = titled(
  "Print the packing slips in two columns",
  designed(
    {
      sessionId: "ses_slips",
      name: "Tidy Walnut",
      state: "Idle",
      repo: SHOP,
      ago: 18,
      startedAgo: 3 * HOUR,
      harness: "Codex",
      harnessVersion: "0.48.0",
      spineItem: ISSUE(384),
    },
    [
      done("ses_slips", 0, "Print the packing slips in two columns, so a long order fits on one page.", 3 * HOUR, 16, [
        says("I look for the code that draws the slip, then I see how many lines fit on one page."),
        raw(
          `cd /root/workspace && rg -n --hidden -g '!**/dist/**' -g '!**/*.snap' "PackingSlip|packing-slip|slipLines" packages apps | sort | head -80`,
          `${SLIPS_PRINT}:14\n${SLIPS_PRINT}:88\napps/web/src/orders/print.tsx:41`,
        ),
        raw(`sed -n '1,220p' ${SLIPS_PRINT}`, "export const PackingSlip = ..."),
        raw(
          `python3 - <<'PY'\nimport json, pathlib\norders = [json.loads(p.read_text()) for p in pathlib.Path('fixtures/orders').glob('*.json')]\nprint(max(len(o['lines']) for o in orders))\nPY`,
          "46",
        ),
        changed(SLIPS_PRINT, "packages/printing/src/packing-slip.css"),
        raw(
          "cd /root/workspace && CI=1 NODE_OPTIONS=--max-old-space-size=3072 npm test --workspace packages/printing -- --reporter=dot --no-file-parallelism 2>&1 | tail -n 40",
          "1 failed\n  packing-slip.test.tsx: 46 lines fit on one page\n    expected 1 page, got 2",
          { failed: true },
        ),
        changed("packages/printing/src/packing-slip.css"),
        raw(
          "cd /root/workspace && CI=1 NODE_OPTIONS=--max-old-space-size=3072 npm test --workspace packages/printing -- --reporter=dot --no-file-parallelism 2>&1 | tail -n 40",
          "27 passed",
        ),
        raw("git -C /root/workspace diff --stat && git -C /root/workspace status --short", "2 files changed"),
        says("The slip has two columns now. An order of 46 products, the longest we have, fits on one page."),
      ]),
      done("ses_slips", 1, "Put the same two columns on the return label.", 40, 22, [
        says("The label is smaller, so I check first how wide a product name may be."),
        raw(
          `cd /root/workspace && rg -n "ReturnLabel" packages apps -g '*.tsx' | head -20`,
          "packages/printing/src/return-label.tsx:9",
        ),
        changed("packages/printing/src/return-label.tsx"),
        raw(
          "cd /root/workspace && npm test --workspace packages/printing -- --reporter=dot 2>&1 | tail -n 40",
          "31 passed",
        ),
        says(
          "The return label has two columns too, and both print the order number in bold. A product name of more than 28 letters goes on a second line.",
        ),
      ]),
      folded(turn("ses_slips", 2, "And print the order number in bold on both.", 36, 1, []), "trn_ses_slips_1"),
    ],
  ),
);

type Brief = {
  id: string;
  title?: string;
  words: string;
  repo?: string;
  ago: number;
  state: Parameters<typeof designed>[0]["state"];
  item?: string;
  tag?: string;
  prompt: string;
  answer: string;
  failed?: { reason: "TurnTimedOut" | "HarnessOutOfMemory"; detail: string };
};

const brief = ({
  id,
  title,
  words,
  repo = SHOP,
  ago,
  state,
  item,
  tag,
  prompt,
  answer,
  failed,
}: Brief): DesignSession => {
  const parts = [
    read("README.md"),
    sh("Run the tests", "cd /root/workspace && npm test", "All tests passed"),
    says(answer),
  ];
  const crewed = tag === undefined ? {} : { tags: [tag], startedBy: FROM_FOREMAN };
  const running = state === "Running" || state === "Queued";
  const end = running
    ? { state: state === "Queued" ? ("Offered" as const) : ("Running" as const) }
    : failed === undefined
      ? { state: "Completed" as const }
      : { state: "Failed" as const, ...failed };
  const first =
    running || title === undefined
      ? turn(id, 0, prompt, ago + 12, 11, state === "Queued" ? [] : running ? parts.slice(0, 2) : parts, { end })
      : done(id, 0, prompt, ago + 12, 12, failed === undefined ? parts : parts.slice(0, 2), { end });
  const session = designed(
    {
      sessionId: id,
      name: words,
      state,
      repo,
      ago,
      startedAgo: ago + 12,
      ...(item !== undefined && { spineItem: item }),
      ...crewed,
    },
    [first],
  );
  return title === undefined ? session : titled(title, session);
};

export const DESIGN_2_SESSIONS: DesignSession[] = [
  DATES,
  DELIVERY,
  RELEASE_FOREMAN,
  COUPON,
  PAGES,
  IMAGES,
  SLIPS,
  PAID_FOREMAN,
  brief({
    id: "ses_weak",
    title:
      "Can you have another look at this? The numbers still look wrong to me since last night and the shop owner asked twice",
    words: "Sunny Pebble",
    repo: STOCK,
    ago: 48,
    state: "Idle",
    prompt:
      "Can you have another look at this? The numbers still look wrong to me since last night and the shop owner asked twice.",
    answer: "The export ran twice last night, so every number was counted double. I removed the second run.",
  }),
  brief({
    id: "ses_old",
    words: "Amber Otter",
    repo: DOCS,
    ago: 70,
    state: "Suspended",
    prompt: "Write a guide for the new refund page.",
    answer: "The guide is written, with one picture for each step.",
  }),
  brief({
    id: "ses_notes",
    title: "Write the notes for version 4",
    words: "Honest Maple",
    repo: DOCS,
    ago: 14,
    state: "Idle",
    tag: "crew:release-4",
    prompt: "Write the release notes for version 4 from the merged pull requests.",
    answer: "The notes are written. Do shop owners get them by mail as well?",
  }),
  brief({
    id: "ses_tax",
    title: "Round the tax per order, not per product",
    words: "Calm Violin",
    ago: 9,
    state: "Running",
    item: ISSUE(402),
    tag: "crew:release-4",
    prompt: "Round the tax per order.",
    answer: "",
  }),
  brief({
    id: "ses_basket",
    title: "Remember the basket for thirty days",
    words: "Early Cedar",
    ago: 5 * HOUR,
    state: "Archived",
    item: PULL(409),
    tag: "crew:release-4",
    prompt: "Remember the basket for thirty days.",
    answer: "The basket stays for thirty days.",
  }),
  brief({
    id: "ses_twice",
    title: "Find the orders that were paid twice",
    words: "Clever Raven",
    ago: 42,
    state: "Suspended",
    tag: "crew:paid-twice",
    prompt: "Find the orders that were paid twice.",
    answer: "17 orders were paid twice, for 1,204 euro in total.",
  }),
  brief({
    id: "ses_sizes",
    title: "Compare the size table with the one of each brand",
    words: "Rapid Willow",
    ago: 2,
    state: "Running",
    tag: "crew:sizes",
    prompt: "Compare the size tables.",
    answer: "",
  }),
  brief({
    id: "ses_sizes_b",
    title: "Show the size table next to the size choice",
    words: "Proud Marble",
    ago: 20,
    state: "Idle",
    tag: "crew:sizes",
    prompt: "Show the size table.",
    answer: "It opens next to the size choice.",
  }),
  brief({
    id: "ses_guide_a",
    title: "Update the guide for taxes",
    words: "Vivid Acorn",
    repo: DOCS,
    ago: 3 * HOUR,
    state: "Idle",
    item: PULL(61, DOCS),
    tag: "crew:guides",
    prompt: "Update the guide for taxes.",
    answer: "",
    failed: { reason: "HarnessOutOfMemory", detail: "The agent used more than the 4 GB of its box." },
  }),
  brief({
    id: "ses_guide_b",
    title: "Update the guide for shipping",
    words: "Noble Quartz",
    repo: DOCS,
    ago: 4 * HOUR,
    state: "Idle",
    tag: "crew:guides",
    prompt: "Update the guide for shipping.",
    answer: "The guide is up to date.",
  }),
  brief({
    id: "ses_export",
    title: "Export last year's orders for the accountant",
    words: "Swift Orchid",
    ago: DAY,
    state: "Archived",
    prompt: "Export last year's orders.",
    answer: "",
    failed: { reason: "TurnTimedOut", detail: "The turn reached its limit of 60 minutes." },
  }),
  brief({
    id: "ses_reviews",
    title: "Hide product reviews with a phone number in them",
    words: "Kind Harpoon",
    ago: 26 * HOUR,
    state: "Stopped",
    item: ISSUE(377),
    prompt: "Hide reviews with a phone number.",
    answer: "Reviews with a phone number wait for a check.",
  }),
  brief({
    id: "ses_foreman_sizes",
    title: "Fewer returns because of a wrong size",
    words: "Bright Falcon",
    ago: 20,
    state: "Idle",
    prompt: "Lower the returns.",
    answer: "Two sessions are on their way.",
  }),
  brief({
    id: "ses_foreman_guides",
    title: "Bring the guides up to date",
    words: "Steady Finch",
    repo: DOCS,
    ago: 3 * HOUR,
    state: "Suspended",
    item: ISSUE(57, DOCS),
    prompt: "Bring the guides up to date.",
    answer: "Two writers are on their way.",
  }),
  brief({
    id: "ses_foreman_speed",
    title: "Make every page load within a second",
    words: "Olive Comet",
    ago: 50,
    state: "Idle",
    item: ISSUE(366),
    prompt: "Make every page fast.",
    answer: "Four pages are fast, two are left.",
  }),
  brief({
    id: "ses_foreman_search",
    title: "Search finds a product with a typing mistake",
    words: "Loyal Ember",
    ago: 90,
    state: "Idle",
    item: ISSUE(371),
    prompt: "Make the search forgiving.",
    answer: "I read how the search works first.",
  }),
  brief({
    id: "ses_foreman_alerts",
    title: "Every alert says how to fix it",
    words: "Humble Beacon",
    repo: STOCK,
    ago: 7,
    state: "Idle",
    item: ISSUE(30, STOCK),
    prompt: "Every alert links to its fix.",
    answer: "Nine of the twelve alerts link to their fix.",
  }),
  brief({
    id: "ses_foreman_phone",
    title: "Pay with a phone in the shop app",
    words: "Golden Ferry",
    ago: 9 * DAY,
    state: "Archived",
    item: ISSUE(341),
    prompt: "Pay with a phone.",
    answer: "It is live.",
  }),
];

export { DAY, DOCS, HOUR, ISSUE, PULL, STOCK, workOf };
