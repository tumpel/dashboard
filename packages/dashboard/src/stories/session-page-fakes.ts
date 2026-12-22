import type {
  EventListener,
  MetricTurnPoint,
  Session,
  SessionListQuery,
  SessionSummary,
  Steer,
  TumpelApi,
  Turn,
} from "../api/port";
import { sessionLabel } from "../fleet";
import { fakeApi, NOW, PERSONAS, TENANT_ID } from "./harness";
import { viewOf } from "./session-fixtures";
import { type DesignSession, PERSONA_NAMES, type TurnTranscript } from "./session-page-fixtures";
import { personaSummary } from "./summaries";

const STREAM_MS = 2_800;
const LIST_PAGE_SIZE = 8;
const PHASES: [string, number][] = [
  ["Claim", 0.6],
  ["Restore", 2.4],
  ["Boot", 1.9],
  ["Clone", 3.1],
  ["FirstOutput", 4.2],
];

const matches = (session: SessionSummary, { search = "", state, personaId }: Partial<SessionListQuery>): boolean =>
  (state === undefined || session.state === state) &&
  (personaId === undefined || session.personaId === personaId) &&
  `${sessionLabel(session)} ${session.repository}`.toLowerCase().includes(search.toLowerCase());

const pageAfter = <T>(items: T[], idOf: (item: T) => string, size: number, after: string | undefined) => {
  const start = after === undefined ? 0 : items.findIndex((item) => idOf(item) === after) + 1;
  const page = items.slice(start, start + size);
  const last = page.at(-1);
  return { items: page, nextCursor: start + size < items.length && last !== undefined ? idOf(last) : null };
};

const phasePoints = ({ turnId, sessionId, createdAt }: Turn): MetricTurnPoint[] => {
  let end = createdAt;
  return PHASES.map(([phase, value]) => {
    end += value * 1000;
    return { turnId, sessionId, at: new Date(end).toISOString(), value, dimensions: { phase } };
  });
};

export const designApi = (designs: DesignSession[], overrides: Partial<TumpelApi> = {}): TumpelApi => {
  const sessions = new Map(designs.map((design) => [design.session.sessionId, structuredClone(design)]));
  const base = fakeApi();
  let listener: EventListener | undefined;
  const find = (sessionId: string): DesignSession => {
    const found = sessions.get(sessionId);
    if (found === undefined) throw new Error(`No design session ${sessionId}; add it to session-page-fixtures.ts`);
    return found;
  };
  const newestTurns = (sessionId: string): Turn[] =>
    find(sessionId)
      .transcript.map(({ turn }) => turn)
      .toReversed();
  const findTurn = (turnId: string): TurnTranscript => {
    const found = [...sessions.values()]
      .flatMap(({ transcript }) => transcript)
      .find(({ turn }) => turn.turnId === turnId);
    if (found === undefined) throw new Error(`No design turn ${turnId}; add it to session-page-fixtures.ts`);
    return found;
  };
  const streamNextLines = (): void => {
    for (const { session, transcript, upcoming } of sessions.values()) {
      const current = transcript.at(-1);
      const next = current?.turn.state === "Running" ? upcoming.shift() : undefined;
      if (current === undefined || next === undefined) continue;
      const { sessionId, state: sessionState } = session;
      const { turnId } = current.turn;
      const after = current.lines.at(-1)?.lineSeq ?? 0;
      const cursor = next.line.lineSeq;
      current.lines.push(next.line);
      current.raw.push(next.raw);
      current.steers = current.steers.map((steer): Steer => ({ ...steer, state: "Delivered" }));
      const frame = { event: "TranscriptAppended", tenantId: TENANT_ID, sessionId, turnId, after } as const;
      const lines = [{ ...next.raw, sessionId, tenantId: TENANT_ID, turnId, createdAt: NOW }];
      listener?.onTranscript({ ...frame, page: { form: "Raw", sessionState, lines, cursor, finished: false } });
      const turns = [{ turnId, lines: [next.line] }];
      listener?.onTranscript({
        ...frame,
        page: { form: "Compact", sessionId, sessionState, turns, cursor, finished: false },
      });
    }
  };
  const api: TumpelApi = {
    ...base,
    listPersonas: async () =>
      PERSONA_NAMES.flatMap((names) =>
        PERSONAS.slice(0, 1).map((persona) => ({ ...personaSummary(persona), ...names })),
      ),
    listSessions: async (query) => {
      const listed = [...sessions.values()]
        .map(({ session }) => session)
        .filter((session) => matches(session, query))
        .sort((left, right) => right.updatedAt - left.updatedAt);
      return pageAfter(listed, ({ sessionId }) => sessionId, LIST_PAGE_SIZE, query.after);
    },
    getSession: async (sessionId) => find(sessionId).session,
    stopSession: async (sessionId) => ({ ...find(sessionId).session, state: "Stopping" }) as Session,
    archiveSession: async (sessionId) => ({ ...find(sessionId).session, state: "Archived" }) as Session,
    listTurns: async (sessionId, after) =>
      pageAfter(newestTurns(sessionId), ({ turnId }) => turnId, Number.POSITIVE_INFINITY, after).items,
    listOlderTurns: async (sessionId, after) => pageAfter(newestTurns(sessionId), ({ turnId }) => turnId, 100, after),
    getTurn: async (turnId) => findTurn(turnId).turn,
    listSteers: async (turnId) => findTurn(turnId).steers,
    steerTurn: async (turnId, prompt) => {
      const { steers } = findTurn(turnId);
      const steerId = `${turnId}_sent_${steers.length}`;
      const steer: Steer = { steerId, turnId, prompt, state: "Pending", createdAt: NOW };
      steers.push(steer);
      return steer;
    },
    cancelTurn: async (turnId) => {
      const found = findTurn(turnId);
      const { session } = find(found.turn.sessionId);
      const failure = {
        reason: "Cancelled" as const,
        detail: "user@example.com cancelled it.",
        failedAt: new Date(NOW).toISOString(),
      };
      found.turn = { ...found.turn, state: "Failed", ...failure };
      if (session.lastTurnId === turnId) Object.assign(session, { lastTurn: found.turn, lastTurnState: "Failed" });
      return found.turn;
    },
    sendTurn: async (sessionId, prompt) => {
      const { session, transcript } = find(sessionId);
      const turn: Turn = {
        turnId: `trn_${sessionId}_sent_${transcript.length}`,
        tenantId: TENANT_ID,
        sessionId,
        boxId: `box_${sessionId}`,
        prompt,
        state: session.state === "Queued" ? "Offered" : "Running",
        lineCount: 0,
        createdAt: NOW,
        updatedAt: NOW,
      };
      transcript.push({ turn, steers: [], lines: [], raw: [] });
      if (session.state !== "Queued")
        Object.assign(session, { state: "Running", lastTurn: turn, lastTurnState: "Running", updatedAt: NOW });
      return turn;
    },
    readTranscript: async (sessionId, { turnId = "", compact, after = 0 }) => {
      const { lines, raw, turn } = findTurn(turnId);
      const sessionState = find(sessionId).session.state;
      const finished = turn.state === "Completed" || turn.state === "Failed";
      const cursor = lines.at(-1)?.lineSeq ?? after;
      if (compact !== true) {
        const texts = raw.filter(({ lineSeq }) => lineSeq > after);
        return {
          form: "Raw",
          sessionState,
          lines: texts.map((line) => ({ ...line, sessionId, tenantId: TENANT_ID, turnId, createdAt: NOW })),
          cursor,
          finished,
        };
      }
      const texts = lines.filter(({ lineSeq }) => lineSeq > after);
      const turns = texts.length === 0 ? [] : [{ turnId, lines: texts }];
      return { form: "Compact", sessionId, sessionState, turns, cursor, finished };
    },
    listSnapshots: async (sessionId) => find(sessionId).details.snapshots,
    listCredentialHandovers: async (sessionId) => find(sessionId).details.handovers,
    listStopFailures: async (sessionId) => find(sessionId).details.stopFailures,
    listSubscriptions: async ({ sessionId = "" }) => {
      const { subscription } = find(sessionId).details;
      return { items: subscription === null ? [] : [subscription], nextCursor: null };
    },
    getSubscription: async () => {
      const found = [...sessions.values()].find(({ details }) => details.subscription !== null)?.details.subscription;
      if (found == null) throw new Error("No design session has a subscription; add one to session-page-fixtures.ts");
      return found;
    },
    getCrew: async (crewId) => ({ ...(await base.getCrew(crewId)), name: "Webhooks crew" }),
    metricTurns: async (metric, query) => {
      const turns = find(query.sessionId ?? "")
        .transcript.map(({ turn }) => turn)
        .filter(({ state }) => state !== "Offered");
      const phases = turns.flatMap(phasePoints);
      const startups = turns.map(({ turnId, sessionId, createdAt }) => ({
        turnId,
        sessionId,
        at: new Date(createdAt).toISOString(),
        value: PHASES.reduce((total, [, seconds]) => total + seconds, 0),
        dimensions: {},
      }));
      const points = metric === "turn.phase" ? phases : startups;
      return { points, cursor: "", finished: true };
    },
    followEvents: (events) => {
      listener = events;
      const timer = setInterval(streamNextLines, STREAM_MS);
      return {
        setTranscriptFollows: (follows) => events.onTranscript({ event: "TranscriptFollowing", sessions: follows }),
        stop: () => clearInterval(timer),
      };
    },
    ...overrides,
  };
  return { ...api, getSessionView: viewOf(api) };
};
