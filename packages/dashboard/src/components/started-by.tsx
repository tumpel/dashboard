import { Link } from "@tanstack/react-router";
import type { Member, Session, SessionSummary, TriggerSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { shortDelivery } from "../triggers";

const triggerName = (triggers: readonly TriggerSummary[], triggerId: string): string =>
  triggers.find((trigger) => trigger.triggerId === triggerId)?.name ?? triggerId;

export const StartedBy = ({
  tenantId,
  startedBy,
  members,
  triggers,
}: {
  tenantId: string;
  startedBy: SessionSummary["startedBy"];
  members: readonly Member[];
  triggers: readonly TriggerSummary[];
}) => {
  if (startedBy.kind === "Person") {
    return <>{members.find((member) => member.principalId === startedBy.principalId)?.email ?? "A person"}</>;
  }
  if (startedBy.kind === "Turn") {
    return (
      <Link
        to="/t/$tenantId/sessions/$sessionId"
        params={{ tenantId, sessionId: startedBy.sessionId }}
        className="hover:underline"
      >
        Another session
      </Link>
    );
  }
  if (startedBy.kind === "Prebuild") return <>Prebuild</>;
  if (startedBy.kind === "Unrecognised") return <>{UNRECOGNISED_LABEL}</>;
  return (
    <Link
      to="/t/$tenantId/triggers/$triggerId"
      params={{ tenantId, triggerId: startedBy.triggerId }}
      className="hover:underline"
    >
      Trigger {triggerName(triggers, startedBy.triggerId)}
    </Link>
  );
};

export const TriggerOriginNote = ({
  tenantId,
  startedBy,
  triggers,
}: {
  tenantId: string;
  startedBy: Session["startedBy"];
  triggers: readonly TriggerSummary[];
}) => {
  if (startedBy.kind !== "Trigger") return null;
  return (
    <p className="mb-4 text-sm text-muted-foreground">
      Started by trigger{" "}
      <Link
        to="/t/$tenantId/triggers/$triggerId"
        params={{ tenantId, triggerId: startedBy.triggerId }}
        className="font-medium text-foreground hover:underline"
      >
        {triggerName(triggers, startedBy.triggerId)}
      </Link>
      , GitHub delivery <span className="font-mono">{shortDelivery(startedBy.deliveryId)}</span>
    </p>
  );
};
