import { Link, useNavigate } from "@tanstack/react-router";
import { ExternalLinkIcon, PlayIcon } from "lucide-react";
import { problemCode, type SubscriptionSummary } from "../api/port";
import { useClock } from "../context";
import { useForeman, useResumeWork } from "../crew-queries";
import { pauseWording } from "../crew-work";
import { relativeTime, sessionLabel } from "../fleet";
import { ProblemBlock } from "./problem-block";
import { StateLabel } from "./state-label";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export const TEXT_LINK = "text-primary underline-offset-4 hover:underline";

export const WorkItemLink = ({ work }: { work: SubscriptionSummary }) =>
  work.spineItem === undefined ? (
    "None"
  ) : (
    <a
      href={work.spineItem}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex max-w-full items-center gap-1.5 ${TEXT_LINK}`}
    >
      <span className="min-w-0 truncate">{work.spineItem.replace("https://", "")}</span>
      <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
    </a>
  );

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
}: {
  tenantId: string;
  work: Extract<SubscriptionSummary, { state: "Paused" }>;
}) => {
  const now = useClock();
  const navigate = useNavigate();
  const resume = useResumeWork(
    tenantId,
    work.subscriptionId,
    () => void navigate({ to: ".", search: (search) => ({ ...search, work: ["Active"] }), hash: true }),
  );
  const { title, detail } = pauseWording(work.reason);
  return (
    <Alert className="gap-1.5 bg-transparent px-3 py-3">
      <AlertTitle>
        {title} <span className="font-normal text-faint">{relativeTime(Date.parse(work.pausedAt), now())}</span>
      </AlertTitle>
      <AlertDescription className="wrap-anywhere">{detail}</AlertDescription>
      <Button className="mt-1.5 justify-self-start" disabled={resume.isPending} onClick={() => resume.mutate()}>
        <PlayIcon aria-hidden /> {resume.isPending ? "Resuming..." : "Resume"}
      </Button>
      {resume.isError && <ProblemBlock className="mt-1.5" error={resume.error} />}
    </Alert>
  );
};
