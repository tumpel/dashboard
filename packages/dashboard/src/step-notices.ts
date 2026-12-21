import type { EventPage, Session, SessionSummary, TumpelApi } from "./api/port.ts";
import { formatTime } from "./fleet.ts";

export type StepNotice = Extract<EventPage["events"][number], { event: "SessionStepScheduled" }>;

export const isStepNotice = (event: EventPage["events"][number]): event is StepNotice =>
  event.event === "SessionStepScheduled";

export const readStepNotices = async (
  listEvents: TumpelApi["listEvents"],
  sessionId: string,
): Promise<StepNotice[]> => {
  const notices: StepNotice[] = [];
  let afterEventId = 0;
  for (;;) {
    const page = await listEvents({ afterEventId, sessionId, event: ["SessionStepScheduled"] });
    if (page.events.length === 0) return notices.reverse();
    notices.push(...page.events.filter(isStepNotice));
    afterEventId = page.lastEventId;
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
