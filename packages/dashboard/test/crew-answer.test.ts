import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventPage, Steer, TurnSummary } from "../src/api/port.ts";
import { type PausedWork, type PauseRead, readPause } from "../src/crew-work.ts";

const pausedAt = 1000;
const work = {
  subscriptionId: "sub_a",
  sessionId: "ses_a",
  cursorEventId: 6,
  pausedAt: new Date(pausedAt).toISOString(),
} as PausedWork;
const asked = { event: "QuestionAsked", subscriptionId: "sub_a", question: "Which one stays?" };
const person = { kind: "Person" };
const crew = { kind: "Subscription" };
const asking = { turnId: "trn_asking", sender: crew, createdAt: 500 };
const later = { turnId: "trn_later", sender: crew, createdAt: 3000 };

const cases: { name: string; events?: object[]; turns?: object[]; steers?: object[]; read: PauseRead }[] = [
  { name: "a pause without a question", events: [], read: { kind: "NoQuestion" } },
  {
    name: "a question of other work",
    events: [{ ...asked, subscriptionId: "sub_b" }],
    read: { kind: "NoQuestion" },
  },
  { name: "an earlier question", events: [{ ...asked, question: "Which goes first?" }], read: { kind: "NoQuestion" } },
  { name: "no reply since the question", turns: [asking], read: { kind: "Unanswered" } },
  {
    name: "a person's turn, also once a later turn runs",
    turns: [later, { turnId: "trn_answer", sender: person, createdAt: 2000 }, asking],
    read: { kind: "Answered", at: 2000 },
  },
  {
    name: "a steer of the turn that asked",
    turns: [later, asking],
    steers: [{ state: "Pending", createdAt: 2000 }],
    read: { kind: "Answered", at: 2000 },
  },
  {
    name: "a steer that never arrived",
    turns: [asking],
    steers: [{ state: "TurnEnded", createdAt: 2000 }],
    read: { kind: "Unanswered" },
  },
  { name: "a later turn that a person may have steered", turns: [later, asking], read: { kind: "Unknown" } },
  { name: "a pause older than the first page of turns", turns: [later], read: { kind: "Unknown" } },
];

for (const { name, events = [asked], turns = [], steers = [], read } of cases) {
  test(`${name} reads as ${read.kind}, from one page of each list`, async () => {
    const requests: string[] = [];
    const answer = await readPause(
      {
        listEvents: async ({ afterEventId }) => {
          requests.push(`events after ${afterEventId}`);
          return { events, lastEventId: 7 } as EventPage;
        },
        listOlderTurns: async () => {
          requests.push("turns");
          return { items: turns as TurnSummary[], nextCursor: "older" };
        },
        listSteers: async (turnId) => {
          requests.push(`steers of ${turnId}`);
          return steers as Steer[];
        },
      },
      work,
      "Which one stays?",
    );
    assert.deepEqual(answer, read);
    assert.deepEqual(requests, ["events after 6", "turns", "steers of trn_asking"].slice(0, requests.length));
  });
}
