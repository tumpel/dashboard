import { Link } from "@tanstack/react-router";
import type { SessionSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { useMembers, useTriggers } from "../queries";

const PersonName = ({ tenantId, principalId }: { tenantId: string; principalId: string }) =>
  useMembers(tenantId).data?.find((member) => member.principalId === principalId)?.email ?? "A person";

const TriggerName = ({ tenantId, triggerId }: { tenantId: string; triggerId: string }) =>
  useTriggers(tenantId).data?.find((trigger) => trigger.triggerId === triggerId)?.name ?? triggerId;

export const StartedBy = ({ tenantId, startedBy }: { tenantId: string; startedBy: SessionSummary["startedBy"] }) => {
  if (startedBy.kind === "Person") return <PersonName tenantId={tenantId} principalId={startedBy.principalId} />;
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
      Trigger <TriggerName tenantId={tenantId} triggerId={startedBy.triggerId} />
    </Link>
  );
};
