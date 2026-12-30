import { Link } from "@tanstack/react-router";
import { PlayIcon } from "lucide-react";
import { problemCode } from "../api/port";
import { useClock } from "../context";
import { useResumeWork } from "../crew-queries";
import { ANSWER_HASH, useCrewTrail } from "../crew-trail";
import { answeredAt, isQuestion, type PausedWork, pauseWording } from "../crew-work";
import { relativeTime } from "../fleet";
import { cn } from "../lib";
import { useSession, useSessionEvents, useSteers } from "../queries";
import { ProblemBlock } from "./problem-block";
import { SessionLink } from "./session-link";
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
  const foreman = useSession(tenantId, sessionId);
  if (foreman.isError && foreman.data === undefined && problemCode(foreman.error) !== "NotFound")
    return <ProblemBlock error={foreman.error} onRetry={() => void foreman.refetch()} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <SessionLink tenantId={tenantId} sessionId={sessionId} subscriptionId={subscriptionId} />
      {foreman.data !== undefined && <StateLabel state={foreman.data.state} />}
    </span>
  );
};

const usePauseNote = (tenantId: string, work: PausedWork) => {
  const byRequest = work.reason.kind === "ByRequest";
  const events = useSessionEvents(tenantId, work.sessionId, byRequest);
  const question = byRequest && (events.isError || isQuestion(work, events.data ?? []));
  const foreman = useSession(tenantId, work.sessionId);
  const steers = useSteers(tenantId, question ? foreman.data?.lastTurn.turnId : undefined);
  const { title, detail } = pauseWording(work.reason);
  const at = Date.parse(work.pausedAt);
  if (!question) return { loading: events.isLoading, title, detail, at, state: "Paused" } as const;
  const loading = foreman.isPending || steers.isLoading;
  const answered = foreman.data === undefined ? undefined : answeredAt(work, foreman.data, steers.data ?? []);
  if (answered === undefined) return { loading, title: "The crew waits for you", detail, at, state: "Asks" } as const;
  return { loading, title: "Answered", detail, at: answered, state: "Answered" } as const;
};

export const PausedNote = ({
  tenantId,
  work,
  className,
}: {
  tenantId: string;
  work: PausedWork;
  className?: string;
}) => {
  const now = useClock();
  const trail = useCrewTrail(work.subscriptionId);
  const resume = useResumeWork(tenantId, work.subscriptionId);
  const { loading, title, detail, at, state } = usePauseNote(tenantId, work);
  if (loading) return <Skeleton className={cn("h-32 w-full", className)} />;
  const asks = state === "Asks";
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
      <AlertDescription className={cn("text-pretty wrap-anywhere", state !== "Answered" && "text-foreground")}>
        {detail}
      </AlertDescription>
      {state === "Answered" && (
        <p className="text-pretty">The answer went to the foreman. The work goes on when you resume it.</p>
      )}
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
