import { Link } from "@tanstack/react-router";
import { PlayIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { problemCode } from "../api/port";
import { useClock } from "../context";
import { useResumeWork } from "../crew-queries";
import { ANSWER_HASH, useCrewTrail } from "../crew-trail";
import { type PausedWork, pauseWording } from "../crew-work";
import { relativeTime } from "../fleet";
import { cn } from "../lib";
import { usePause, useSession } from "../queries";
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

const useOnScreen = () => {
  const [onScreen, setOnScreen] = useState(false);
  const watch = useCallback((element: HTMLElement | null) => {
    if (element === null) return;
    const observer = new IntersectionObserver((entries) => setOnScreen(entries.at(-1)?.isIntersecting === true));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { onScreen, watch };
};

const QUESTION_WORDING = {
  Unanswered: { title: "The crew waits for you", resume: "Resume without an answer" },
  Unknown: { title: "The crew asked you a question", resume: "Resume" },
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
  const { onScreen, watch } = useOnScreen();
  const pause = usePause(tenantId, work, onScreen);
  if (work.reason.kind === "ByRequest" && pause.isPending)
    return <Skeleton ref={watch} className={cn("h-32 w-full", className)} />;
  const read = pause.isError ? undefined : pause.data;
  const answered = read?.kind === "Answered" ? read : undefined;
  const question = read?.kind === "Unanswered" || read?.kind === "Unknown" ? QUESTION_WORDING[read.kind] : undefined;
  const { title, detail } = pauseWording(work.reason);
  return (
    <Alert
      ref={watch}
      className={cn(
        "gap-1 border-transparent bg-[color-mix(in_srgb,var(--fabric-warn)_10%,var(--fabric-surface))] px-3.5 py-3",
        className,
      )}
    >
      <AlertTitle>
        {answered ? "Answered" : (question?.title ?? title)}{" "}
        <span className="font-normal text-muted-foreground">
          {relativeTime(answered?.at ?? Date.parse(work.pausedAt), now())}
        </span>
      </AlertTitle>
      <AlertDescription className={cn("text-pretty wrap-anywhere", answered === undefined && "text-foreground")}>
        {detail}
      </AlertDescription>
      {answered !== undefined && (
        <p className="text-pretty">The answer went to the foreman. The work goes on when you resume it.</p>
      )}
      <div className="mt-1.5 flex flex-wrap gap-2">
        {question !== undefined && (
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
        <Button
          variant={question === undefined ? "default" : "secondary"}
          disabled={resume.isPending}
          onClick={() => resume.mutate()}
        >
          {question === undefined && <PlayIcon aria-hidden />}{" "}
          {resume.isPending ? "Resuming..." : (question?.resume ?? "Resume")}
        </Button>
      </div>
      {pause.isError && <ProblemBlock className="mt-1.5" error={pause.error} onRetry={() => void pause.refetch()} />}
      {resume.isError && <ProblemBlock className="mt-1.5" error={resume.error} />}
    </Alert>
  );
};
