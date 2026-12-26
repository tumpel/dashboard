import { Link } from "@tanstack/react-router";
import type { ScheduleTriggerSource, TriggerSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { cn } from "../lib";
import type { ScheduleTrigger } from "../triggers";
import { RepositoryLink } from "./references";
import { Badge } from "./ui/badge";

export const ScheduleStateBadge = ({ state }: { state: ScheduleTriggerSource["state"] }) => {
  const armed = state.kind === "Armed";
  return (
    <Badge variant="outline" className={armed ? "tint [--c:var(--fabric-good)]" : undefined}>
      <span className={cn("size-1.5 rounded-full", armed ? "bg-success" : "bg-muted-foreground")} aria-hidden />
      {state.kind === "Unrecognised" ? UNRECOGNISED_LABEL : state.kind}
    </Badge>
  );
};

const SessionLink = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => (
  <Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }} className="font-mono hover:underline">
    {sessionId}
  </Link>
);

export const ScheduleTarget = ({
  tenantId,
  trigger,
}: {
  tenantId: string;
  trigger: ScheduleTrigger<TriggerSummary>;
}) => {
  const repository =
    trigger.source.repository === undefined ? "" : <RepositoryLink repository={trigger.source.repository} />;
  if (trigger.sessionId !== undefined) {
    return (
      <>
        Sends a turn to <SessionLink tenantId={tenantId} sessionId={trigger.sessionId} />
      </>
    );
  }
  if (trigger.handover !== undefined) {
    return (
      <>
        Hands over from <SessionLink tenantId={tenantId} sessionId={trigger.handover.sessionId} /> on {repository}
      </>
    );
  }
  return <>New session on {repository}</>;
};
