import type { EventPage, Session, SessionSummary, TumpelApi } from "./api/port.ts";
import { formatTime } from "./fleet.ts";
import { cursorKeptAfter } from "./triggers.ts";

export type StepNotice = Extract<EventPage["events"][number], { event: "SessionStepScheduled" }>;

export const isStepNotice = (event: EventPage["events"][number]): event is StepNotice =>
  event.event === "SessionStepScheduled";

export const stepNoticesKey = (tenantId: string, sessionId: string) => [tenantId, "stepNotices", sessionId] as const;

export interface StepNoticeFeed {
  cursor: number;
  notices: StepNotice[];
}

export const readStepNotices = async (
  listEvents: TumpelApi["listEvents"],
  sessionId: string,
  previous: StepNoticeFeed | undefined,
): Promise<StepNoticeFeed> => {
  let cursor = previous?.cursor ?? 0;
  let notices = previous?.notices ?? [];
  for (;;) {
    const page = await listEvents({ afterEventId: cursor, sessionId, event: ["SessionStepScheduled"] }).catch(
      (error: unknown) => cursorKeptAfter(error, cursor),
    );
    if (typeof page === "number") {
      cursor = page;
      continue;
    }
    if (page.events.length === 0) return { cursor, notices };
    notices = [...notices, ...page.events.filter(isStepNotice)];
    cursor = page.lastEventId;
  }
};

const STEP_WORDS: Record<string, string> = {
  Suspend: "suspends",
  Stop: "stops",
  Archive: "archives",
};

export const stepText = (step: string, dueAt: string): string => {
  const when = formatTime(Date.parse(dueAt));
  const verb = STEP_WORDS[step];
  if (verb === undefined)
    return `takes its next step at ${when}. This dashboard does not know the step. Reload the page to update it.`;
  return `${verb} at ${when}`;
};

export const nextOf = (session: Session | SessionSummary): { step: string; dueAt: string } | undefined =>
  session.state === "Idle" || session.state === "Suspended" || session.state === "Stopped" ? session.next : undefined;
