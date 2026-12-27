import { CircleCheckIcon, CircleDashedIcon, CircleMinusIcon, CircleQuestionMarkIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ForemanLink } from "../components/crew-work";
import { Row, Rows } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { ReadSection } from "../components/read-section";
import { ArbiterLink, TriggerLink } from "../components/references";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { useNow } from "../context";
import { relativeTime } from "../fleet";
import { cn } from "../lib";
import { useArbiters } from "../queries";
import {
  type ConditionVerdict,
  type LatestVerdict,
  latestVerdict,
  newsOf,
  type SessionEvent,
  type SessionNews,
  type SmartCondition,
  type SmartSubscription,
} from "../smart-subscriptions";

const KEPT_MS = 7 * 24 * 60 * 60_000;
const NEWS_SHOWN = 5;

export interface EventsRead {
  data: SessionEvent[] | undefined;
  error: Error | null;
  refetch: () => unknown;
}

export type TurnLink = (turnId: string) => ReactNode;

const VERDICTS: Record<
  ConditionVerdict["verdict"] | "None",
  { label: string; tint: string; icon: typeof CircleCheckIcon }
> = {
  Yes: { label: "Yes", tint: "[--c:var(--fabric-accent)]", icon: CircleCheckIcon },
  No: { label: "No", tint: "[--c:var(--fabric-faint)]", icon: CircleMinusIcon },
  Unsure: { label: "Unsure", tint: "[--c:var(--fabric-warn)]", icon: CircleQuestionMarkIcon },
  None: { label: "Not checked", tint: "[--c:var(--fabric-faint)]", icon: CircleDashedIcon },
  Unrecognised: { label: UNRECOGNISED_LABEL, tint: "[--c:var(--fabric-warn)]", icon: CircleQuestionMarkIcon },
};

const VerdictLabel = ({ verdict }: { verdict: keyof typeof VERDICTS }) => {
  const { label, tint, icon: Icon } = VERDICTS[verdict];
  return (
    <span className={cn("tint inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs", tint)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
};

const ConditionText = ({ condition }: { condition: SmartCondition }) => {
  if (condition.judge === "Unrecognised") return "Unknown condition. Reload the page to update the dashboard.";
  if (condition.judge === "Arbiter") return condition.condition;
  return (
    <>
      The last answer matches the pattern <code className="font-mono text-xs">{condition.pattern}</code>
    </>
  );
};

const ArbiterName = ({ tenantId, arbiterId }: { tenantId: string; arbiterId: string }) => {
  const arbiters = useArbiters(tenantId).data;
  if (arbiters === undefined) return "an arbiter";
  if (!arbiters.some((arbiter) => arbiter.arbiterId === arbiterId)) return "a deleted arbiter";
  return (
    <>
      the arbiter <ArbiterLink tenantId={tenantId} arbiterId={arbiterId} arbiters={arbiters} />
    </>
  );
};

const CheckedNote = ({
  tenantId,
  condition,
  latest,
  setAt,
  turnLink,
  now,
}: {
  tenantId: string;
  condition: SmartCondition;
  latest: LatestVerdict | undefined;
  setAt: number;
  turnLink: TurnLink;
  now: number;
}) => {
  const by = condition.judge === "Arbiter" && (
    <>
      {" by "}
      <ArbiterName tenantId={tenantId} arbiterId={condition.arbiterId} />
    </>
  );
  if (latest !== undefined)
    return (
      <>
        After {turnLink(latest.turnId)}, {relativeTime(latest.at, now)}
        {by && <>,{by}</>}
      </>
    );
  if (now - setAt > KEPT_MS) return "No check in the last 7 days";
  return <>First check when a turn finishes{by && <>,{by}</>}</>;
};

export const ConditionsSection = ({
  tenantId,
  subscriptions,
  events,
  turnLink,
}: {
  tenantId: string;
  subscriptions: SmartSubscription[];
  events: EventsRead;
  turnLink: TurnLink;
}) => {
  const now = useNow();
  const set = subscriptions.filter(({ conditions }) => conditions.length > 0);
  if (set.length === 0) return null;
  return (
    <ReadSection
      title="Conditions of the foreman"
      description="Checked after each finished turn. A yes or an unsure wakes the foreman."
    >
      {set.map(({ foremanSessionId, conditions, updatedAt }) => (
        <div key={foremanSessionId} className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <div className="flex flex-wrap items-center gap-x-1.5 text-sm">
            <span className="text-muted-foreground">Set by</span>
            <ForemanLink tenantId={tenantId} sessionId={foremanSessionId} />
          </div>
          <Rows>
            {conditions.map((condition) => {
              const latest = latestVerdict(events.data ?? [], foremanSessionId, condition);
              return (
                <li key={JSON.stringify(condition)} className="grid grid-cols-[minmax(0,1fr)] gap-1 py-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 wrap-anywhere">
                      <ConditionText condition={condition} />
                    </span>
                    {events.data !== undefined && <VerdictLabel verdict={latest?.verdict.verdict ?? "None"} />}
                    {events.data === undefined && events.error === null && <Skeleton className="h-5 w-16 shrink-0" />}
                  </div>
                  {latest?.verdict.verdict === "Unsure" && (
                    <p className="text-xs wrap-anywhere">{latest.verdict.detail}</p>
                  )}
                  {events.data !== undefined && (
                    <p className="text-xs text-muted-foreground">
                      <CheckedNote
                        tenantId={tenantId}
                        condition={condition}
                        latest={latest}
                        setAt={updatedAt}
                        turnLink={turnLink}
                        now={now}
                      />
                    </p>
                  )}
                </li>
              );
            })}
          </Rows>
        </div>
      ))}
      {events.data === undefined && events.error !== null && (
        <ProblemBlock error={events.error} onRetry={() => void events.refetch()} />
      )}
    </ReadSection>
  );
};

const NewsRow = ({
  tenantId,
  news,
  turnLink,
  now,
}: {
  tenantId: string;
  news: SessionNews;
  turnLink: TurnLink;
  now: number;
}) => {
  const aside = relativeTime(news.createdAt, now);
  if (news.event === "SessionAtRest")
    return (
      <Row title="No next turn" aside={aside}>
        <span className="text-xs text-muted-foreground">
          {turnLink(news.turnId)} ended, and nothing was set to start another one.
        </span>
      </Row>
    );
  if (news.event === "QuestionAsked")
    return (
      <Row title="Asked a question" aside={aside}>
        <span className="wrap-anywhere">{news.question}</span>
        <span className="text-xs text-muted-foreground">It paused its own work until someone answers.</span>
      </Row>
    );
  return (
    <Row title="A trigger could not wake it" aside={aside}>
      <span className="text-xs wrap-anywhere text-muted-foreground">
        <TriggerLink tenantId={tenantId} triggerId={news.triggerId} />. {news.refusal.detail}
      </span>
    </Row>
  );
};

export const NewsSection = ({
  tenantId,
  events,
  turnLink,
}: {
  tenantId: string;
  events: EventsRead;
  turnLink: TurnLink;
}) => {
  const now = useNow();
  const [whole, setWhole] = useState(false);
  const news = newsOf(events.data ?? []);
  if (news.length === 0) return null;
  const shown = whole ? news : news.slice(0, NEWS_SHOWN);
  return (
    <ReadSection title="Events" description="What happened besides its turns, for the last 7 days.">
      <Rows>
        {shown.map((each) => (
          <NewsRow key={each.eventId} tenantId={tenantId} news={each} turnLink={turnLink} now={now} />
        ))}
      </Rows>
      {shown.length < news.length && (
        <Button variant="secondary" className="justify-self-start" onClick={() => setWhole(true)}>
          Show all {news.length} events
        </Button>
      )}
    </ReadSection>
  );
};
