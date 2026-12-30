import { Link } from "@tanstack/react-router";
import { PlayIcon } from "lucide-react";
import { problemCode, type SubscriptionSummary } from "../api/port";
import { useClock } from "../context";
import { useForeman, useResumeWork } from "../crew-queries";
import { pauseWording } from "../crew-work";
import { relativeTime, sessionLabel } from "../fleet";
import { cn } from "../lib";
import { ProblemBlock } from "./problem-block";
import { TEXT_LINK } from "./references";
import { StateLabel } from "./state-label";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export const ForemanLink = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => {
  const foreman = useForeman(tenantId, sessionId);
  if (foreman.isPending) return <Skeleton className="h-5 w-40" />;
  if (problemCode(foreman.error) === "NotFound") return "Deleted session";
  if (foreman.data === undefined) return <ProblemBlock error={foreman.error} onRetry={() => void foreman.refetch()} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }} className={TEXT_LINK}>
        {sessionLabel(foreman.data)}
      </Link>
      <StateLabel state={foreman.data.state} />
    </span>
  );
};

export const PausedNote = ({
  tenantId,
  work,
  className,
  onResumed,
}: {
  tenantId: string;
  work: Extract<SubscriptionSummary, { state: "Paused" }>;
  className?: string;
  onResumed?: () => void;
}) => {
  const now = useClock();
  const resume = useResumeWork(tenantId, work.subscriptionId, () => onResumed?.());
  const { title, detail } = pauseWording(work.reason);
  return (
    <Alert
      className={cn(
        "gap-1 border-transparent bg-[color-mix(in_srgb,var(--fabric-warn)_10%,var(--fabric-surface))] px-3.5 py-3",
        className,
      )}
    >
      <AlertTitle>
        {title} <span className="font-normal text-faint">{relativeTime(Date.parse(work.pausedAt), now())}</span>
      </AlertTitle>
      <AlertDescription className="text-foreground text-pretty wrap-anywhere">{detail}</AlertDescription>
      <Button className="mt-1.5 justify-self-start" disabled={resume.isPending} onClick={() => resume.mutate()}>
        <PlayIcon aria-hidden /> {resume.isPending ? "Resuming..." : "Resume"}
      </Button>
      {resume.isError && <ProblemBlock className="mt-1.5" error={resume.error} />}
    </Alert>
  );
};
