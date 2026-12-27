import type { Arbiter, Subscription, Trigger } from "../api/port";
import type { ConditionVerdict, SessionEvent, SmartCondition, SmartSubscription } from "../smart-subscriptions";
import type { ListedEvent } from "../wake-events";
import { NOW, TENANT_ID } from "./harness";
import { at, calls, costs, DESIGN_SESSIONS, type DesignSession, designed, says, turn } from "./session-page-fixtures";
import { TRIGGERS } from "./trigger-fixtures";

export const BUILT_IN: ListedEvent[] = [
  "SubscriptionEnded",
  "QuestionAsked",
  "TurnFailed",
  "SessionFailed",
  "StartRefused",
  "CapacityAvailable",
  "SoftLimitPassed",
  "WakeTriggersNearLimit",
];

const [wakingTrigger] = TRIGGERS;
if (wakingTrigger === undefined) throw new Error("The design needs a trigger fixture");

const HOUR = 60;
const DAY = 24 * HOUR;
const FOREMAN = "ses_foreman";

export const ARBITERS: Arbiter[] = [
  {
    arbiterId: "arb_judgement",
    tenantId: TENANT_ID,
    name: "foreman-judgement",
    provider: "OpenRouter",
    model: "placeholder-model",
    secretSetId: "sst_placeholder01",
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const asks = (condition: string, arbiterId = "arb_judgement"): SmartCondition => ({
  judge: "Arbiter",
  arbiterId,
  condition,
});
const matches = (pattern: string): SmartCondition => ({ judge: "Regex", pattern });

const GREEN = asks("The pull request is open and its checks are green.");
const CHURNING = asks("The agent repeats the same steps and nothing new comes out.");
const BLOCKED = matches("(?i)blocked (on|by) .+");
const MET = asks("The goal is met.");
const WAITS = asks("The session waits for an answer to a question.");
const LONG_PATTERN = "(?i)(waiting|blocked) (on|for|by) (a|the) (person|review|decision|release|credential)";
const LONG = asks(
  "Every page of the billing section shows the new prices in euros, dollars and pounds, the old prices are gone from the emails and the invoices, and the pull request says which of these pages the agent opened itself and which it only read in the code.",
);

const yes = (condition: SmartCondition): ConditionVerdict => ({ verdict: "Yes", condition });
const no = (condition: SmartCondition): ConditionVerdict => ({ verdict: "No", condition });
const unsure = (condition: SmartCondition, detail: string): ConditionVerdict => ({
  verdict: "Unsure",
  condition,
  detail,
});

export interface SmartSession {
  subscriptions: SmartSubscription[];
  events: SessionEvent[];
}

const set = (sessionId: string, conditions: SmartCondition[], ago: number): SmartSubscription => ({
  foremanSessionId: FOREMAN,
  sessionId,
  conditions,
  createdAt: at(ago),
  updatedAt: at(ago),
});

let lastEventId = 900;
const envelope = (sessionId: string, ago: number) => {
  lastEventId += 1;
  return { eventId: 1_000_000 - ago * 100 + (lastEventId % 100), tenantId: TENANT_ID, sessionId, createdAt: at(ago) };
};

const judged = (
  sessionId: string,
  turnIndex: number,
  ago: number,
  verdicts: ConditionVerdict[],
  { atRest = false }: { atRest?: boolean } = {},
): SessionEvent => ({
  ...envelope(sessionId, ago),
  event: "TurnJudged",
  turnId: `trn_${sessionId}_${turnIndex}`,
  foremanSessionId: FOREMAN,
  atRest,
  verdicts,
});

const noNextTurn = (sessionId: string, turnIndex: number, ago: number): SessionEvent => ({
  ...envelope(sessionId, ago),
  event: "SessionAtRest",
  turnId: `trn_${sessionId}_${turnIndex}`,
});

const asked = (sessionId: string, question: string, ago: number): SessionEvent => ({
  ...envelope(sessionId, ago),
  event: "QuestionAsked",
  subscriptionId: "sub_1",
  question,
});

const notWoken = (sessionId: string, triggerId: string, ago: number): SessionEvent => ({
  ...envelope(sessionId, ago),
  event: "TriggerStartRefused",
  triggerId,
  deliveryId: "a03c7e10-4b2f-11f1-9c1e-placeholder",
  refusal: { code: "NoHostOnline", detail: "No host is online with a free box slot. Start a host, then try again." },
});

const FROM_FOREMAN = { kind: "Turn" as const, sessionId: FOREMAN, turnId: "trn_ses_foreman_1" };

const job = (
  sessionId: string,
  name: string,
  state: "Idle" | "Running",
  repo: string,
  ago: number,
  turns: { prompt: string; answer: string; ago: number; minutes: number }[],
): DesignSession => {
  const [first, ...rest] = turns.map(({ prompt, answer, ago: startedAgo, minutes }, index) =>
    turn(
      sessionId,
      index + 1,
      prompt,
      startedAgo,
      minutes,
      [
        calls("Bash", "npm test"),
        says(answer),
        ...(state === "Running" && index === turns.length - 1 ? [] : [costs(420_000)]),
      ],
      {
        sender: FROM_FOREMAN,
        ...(state === "Running" && index === turns.length - 1 && { end: { state: "Running" as const } }),
      },
    ),
  );
  if (first === undefined) throw new Error(`The job ${sessionId} needs a turn`);
  return designed({ sessionId, name, state, repo, ago, startedAgo: turns[0]?.ago ?? ago, tags: ["crew:webhooks"] }, [
    first,
    ...rest,
  ]);
};

const PAYMENTS = "acme/payments-api";
const WEB = "acme/web";

const DONE = job("ses_done", "bold badger", "Idle", PAYMENTS, 12, [
  {
    prompt: "Retry failed deliveries with a growing delay, and open a pull request.",
    answer: "The retries work. The pull request is open and its checks still run.",
    ago: 96,
    minutes: 41,
  },
  {
    prompt: "Two checks fail. Fix them.",
    answer: "Both checks were about the same date format. All checks are green now.",
    ago: 38,
    minutes: 26,
  },
]);

const GOES_ON = job("ses_goes_on", "keen otter", "Idle", PAYMENTS, 9, [
  {
    prompt: "Show dead deliveries on the page.",
    answer: "The page is ready. I set a trigger, so I go on when the checks of the pull request end.",
    ago: 47,
    minutes: 38,
  },
]);

const STOPPED = job("ses_no_next", "shy marten", "Idle", PAYMENTS, 26, [
  {
    prompt: "Send an alert when a delivery is dead.",
    answer: "The alert works on my side. I set a schedule to look at the checks again.",
    ago: 5 * HOUR,
    minutes: 50,
  },
  {
    prompt: "Look at the checks again.",
    answer: "I did 20 rounds and one check still fails. I stop here.",
    ago: 74,
    minutes: 48,
  },
]);

const UNSURE = job("ses_unsure", "calm finch", "Idle", WEB, 7, [
  {
    prompt: "Move the checkout to the new date library, and open a pull request.",
    answer: "The pull request is open. I did not look at every check yet.",
    ago: 58,
    minutes: 51,
  },
]);

const FRESH = job("ses_fresh", "quick lynx", "Running", WEB, 0, [
  {
    prompt: "Shrink the images on the home page, and open a pull request.",
    answer: "I'll measure the page first.",
    ago: 4,
    minutes: 4,
  },
]);

const SHARED = job("ses_shared", "plain robin", "Idle", WEB, 33, [
  {
    prompt: "Review the pull request about the new prices.",
    answer: "I posted the review with four comments. Three have an answer.",
    ago: 71,
    minutes: 38,
  },
]);

const OLD = job("ses_old", "slow newt", "Idle", WEB, 9 * DAY, [
  {
    prompt: "Update the start guide.",
    answer: "The guide matches the new screens. The pull request is open.",
    ago: 9 * DAY + 35,
    minutes: 35,
  },
]);

const BUSY = job(
  "ses_busy",
  "busy wren",
  "Idle",
  WEB,
  18,
  [5, 4, 3, 2, 1, 0].map((days, index) => ({
    prompt: index === 0 ? "Keep the dependencies up to date." : "The next update is out. Go on.",
    answer: "The update is in, and all tests pass.",
    ago: days * DAY + 60,
    minutes: 42,
  })),
);

const NEWER = job("ses_newer", "new heron", "Idle", WEB, 15, [
  { prompt: "Check the links.", answer: "Every link works.", ago: 40, minutes: 25 },
]);

const listened = BUILT_IN.filter((event) => event !== "Unrecognised") as Subscription["events"];

const foremanWith = (sessionId: string, name: string, subscription: Partial<Subscription>): DesignSession => {
  const found = DESIGN_SESSIONS.find(({ session }) => session.sessionId === FOREMAN);
  if (found === undefined || found.details.subscription === null) throw new Error("The foreman needs a subscription");
  return {
    ...found,
    session: { ...found.session, sessionId, name },
    details: {
      ...found.details,
      stopFailures: [],
      subscription: { ...found.details.subscription, events: listened, sessionId, ...subscription } as Subscription,
    },
  };
};

const ASKING = foremanWith("ses_asking", "wise crane", {
  state: "Paused",
  reason: {
    kind: "ByRequest",
    message: "The old receiver still gets 40 deliveries a day. Do we turn it off, or keep it until January?",
  },
  pausedAt: new Date(at(16)).toISOString(),
});

export const SMART_SESSIONS: DesignSession[] = [
  DONE,
  GOES_ON,
  STOPPED,
  UNSURE,
  FRESH,
  SHARED,
  OLD,
  BUSY,
  NEWER,
  foremanWith(FOREMAN, "steady heron", {}),
  ASKING,
];

export const SMART: Record<string, SmartSession> = {
  ses_done: {
    subscriptions: [set("ses_done", [MET, CHURNING, BLOCKED], 96)],
    events: [
      judged("ses_done", 1, 55, [no(MET), no(CHURNING), no(BLOCKED)]),
      judged("ses_done", 2, 12, [yes(MET), no(CHURNING), no(BLOCKED)], { atRest: true }),
      noNextTurn("ses_done", 1, 55),
      noNextTurn("ses_done", 2, 12),
    ],
  },
  ses_goes_on: {
    subscriptions: [set("ses_goes_on", [MET, CHURNING], 47)],
    events: [judged("ses_goes_on", 1, 9, [no(MET), no(CHURNING)])],
  },
  ses_no_next: {
    subscriptions: [set("ses_no_next", [MET, BLOCKED], 5 * HOUR)],
    events: [
      judged("ses_no_next", 1, 4 * HOUR, [no(MET), no(BLOCKED)]),
      notWoken("ses_no_next", "trg_checks", 3 * HOUR),
      judged("ses_no_next", 2, 26, [no(MET), no(BLOCKED)], { atRest: true }),
      noNextTurn("ses_no_next", 2, 26),
    ],
  },
  ses_unsure: {
    subscriptions: [set("ses_unsure", [MET, CHURNING, asks("The pull request says what changed.", "arb_gone")], 58)],
    events: [
      judged("ses_unsure", 1, 7, [
        unsure(MET, "The arbiter leaned to yes, but it was only 71 percent sure."),
        unsure(CHURNING, "The arbiter gave no answer within 30 seconds."),
        unsure(asks("The pull request says what changed.", "arb_gone"), "The arbiter of this condition was deleted."),
      ]),
    ],
  },
  ses_fresh: { subscriptions: [set("ses_fresh", [GREEN, BLOCKED], 4)], events: [] },
  ses_shared: {
    subscriptions: [set("ses_shared", [WAITS, CHURNING, LONG, matches(LONG_PATTERN)], 71)],
    events: [judged("ses_shared", 1, 33, [no(WAITS), no(CHURNING), yes(LONG), no(matches(LONG_PATTERN))])],
  },
  ses_old: { subscriptions: [set("ses_old", [GREEN], 9 * DAY)], events: [] },
  ses_busy: {
    subscriptions: [set("ses_busy", [CHURNING], 5 * DAY)],
    events: [
      judged("ses_busy", 6, 18, [no(CHURNING)], { atRest: true }),
      ...[5, 4, 3, 2, 1, 0].map((days, index) => noNextTurn("ses_busy", index + 1, days * DAY + 18)),
      notWoken("ses_busy", "trg_checks", 2 * DAY + 5 * HOUR),
    ],
  },
  ses_newer: {
    subscriptions: [set("ses_newer", [{ judge: "Unrecognised" }, GREEN], 40)],
    events: [judged("ses_newer", 1, 15, [{ verdict: "Unrecognised", condition: GREEN }])],
  },
  ses_asking: {
    subscriptions: [],
    events: [
      asked(
        "ses_asking",
        "The old receiver still gets 40 deliveries a day. Do we turn it off, or keep it until January?",
        16,
      ),
    ],
  },
};

export const WAKING_TRIGGER: Trigger = {
  ...wakingTrigger,
  triggerId: "trg_checks",
  name: "checks-of-the-pull-request",
  sessionId: "ses_goes_on",
};
