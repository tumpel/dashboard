import { Link } from "@tanstack/react-router";
import { PlayIcon } from "lucide-react";
import { problemCode } from "../api/port";
import { useClock } from "../context";
import { useForeman, useResumeWork } from "../crew-queries";
import { ANSWER_HASH, useCrewTrail } from "../crew-trail";
import { answeredAt, isQuestion, type PausedWork, pauseWording } from "../crew-work";
import { relativeTime, sessionLabel } from "../fleet";
import { cn } from "../lib";
import { useSessionEvents, useSteers } from "../queries";
import { ProblemBlock } from "./problem-block";
import { TEXT_LINK } from "./references";
import { StateLabel } from "./state-label";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export const ForemanLink = ({
  tenantId,
  sessionId,
  subscriptionId,
}: {
  tenantId: string;
  sessionId: string;
  subscriptionId?: string;
}) => {
  const trail = useCrewTrail(subscriptionId);
  const foreman = useForeman(tenantId, sessionId);
  if (foreman.isPending) return <Skeleton className="h-5 w-40" />;
  if (problemCode(foreman.error) === "NotFound") return "Deleted session";
  if (foreman.data === undefined) return <ProblemBlock error={foreman.error} onRetry={() => void foreman.refetch()} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }} search={trail} className={TEXT_LINK}>
        {sessionLabel(foreman.data)}
      </Link>
      <StateLabel state={foreman.data.state} />
    </span>
  );
};

const usePause = (tenantId: string, work: PausedWork) => {
  const events = useSessionEvents(tenantId, work.sessionId);
  const foreman = useForeman(tenantId, work.sessionId);
  const byRequest = work.reason.kind === "ByRequest";
  const question = byRequest && (events.isError || isQuestion(work, events.data ?? []));
  const steers = useSteers(tenantId, question ? foreman.data?.lastTurnId : undefined);
  if (byRequest && events.isPending) return "Loading";
  if (!question) return { ...pauseWording(work.reason), asks: false, at: Date.parse(work.pausedAt), after: undefined };
  if (foreman.isPending || steers.isLoading) return "Loading";
  const { detail } = pauseWording(work.reason);
  const answered = foreman.data === undefined ? undefined : answeredAt(work, foreman.data, steers.data ?? []);
  if (answered === undefined)
    return { title: "The crew waits for you", detail, asks: true, at: Date.parse(work.pausedAt), after: undefined };
  return {
    title: "Answered",
    detail,
    asks: false,
    at: answered,
    after: "The answer went to the foreman. The work goes on when you resume it.",
  };
};

export const PausedNote = ({
  tenantId,
  work,
  className,
  onResumed,
}: {
  tenantId: string;
  work: PausedWork;
  className?: string;
  onResumed?: () => void;
}) => {
  const now = useClock();
  const trail = useCrewTrail(work.subscriptionId);
  const resume = useResumeWork(tenantId, work.subscriptionId, () => onResumed?.());
  const pause = usePause(tenantId, work);
  if (pause === "Loading") return <Skeleton className={cn("h-32 w-full", className)} />;
  const { title, detail, asks, at, after } = pause;
  const resumeLabel = asks ? "Resume without an answer" : "Resume";
  return (
    <Alert
      className={cn(
        "gap-1 border-transparent bg-[color-mix(in_srgb,var(--fabric-warn)_10%,var(--fabric-surface))] px-3.5 py-3",
        className,
      )}
    >
      <AlertTitle>
        {title} <span className="font-normal text-muted-foreground">{relativeTime(at, now())}</span>
      </AlertTitle>
      <AlertDescription className={cn("text-pretty wrap-anywhere", after === undefined && "text-foreground")}>
        {detail}
      </AlertDescription>
      {after !== undefined && <p className="text-pretty">{after}</p>}
      <div className="mt-1.5 flex flex-wrap gap-2">
        {asks && (
          <Button
            nativeButton={false}
            render={
              <Link
                to="/t/$tenantId/sessions/$sessionId"
                params={{ tenantId, sessionId: work.sessionId }}
                search={trail}
                hash={ANSWER_HASH}
              />
            }
          >
            Answer
          </Button>
        )}
        <Button variant={asks ? "secondary" : "default"} disabled={resume.isPending} onClick={() => resume.mutate()}>
          {!asks && <PlayIcon aria-hidden />} {resume.isPending ? "Resuming..." : resumeLabel}
        </Button>
      </div>
      {resume.isError && <ProblemBlock className="mt-1.5" error={resume.error} />}
    </Alert>
  );
};
