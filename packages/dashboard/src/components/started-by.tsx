import { Link } from "@tanstack/react-router";
import type { SessionSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { useMembers } from "../queries";
import { TEXT_LINK, TriggerLink } from "./references";

const PersonLink = ({ tenantId, principalId }: { tenantId: string; principalId: string }) => (
  <Link to="/t/$tenantId/members" params={{ tenantId }} className={TEXT_LINK}>
    {useMembers(tenantId).data?.find((member) => member.principalId === principalId)?.email ?? "A person"}
  </Link>
);

export const StartedBy = ({ tenantId, startedBy }: { tenantId: string; startedBy: SessionSummary["startedBy"] }) => {
  if (startedBy.kind === "Person") return <PersonLink tenantId={tenantId} principalId={startedBy.principalId} />;
  if (startedBy.kind === "Turn") {
    return (
      <Link
        to="/t/$tenantId/sessions/$sessionId"
        params={{ tenantId, sessionId: startedBy.sessionId }}
        className={TEXT_LINK}
      >
        Another session
      </Link>
    );
  }
  if (startedBy.kind === "Prebuild") return <>Prebuild</>;
  if (startedBy.kind === "Unrecognised") return <>{UNRECOGNISED_LABEL}</>;
  return <TriggerLink tenantId={tenantId} triggerId={startedBy.triggerId} />;
};
