import { Link } from "@tanstack/react-router";
import type { SessionSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { useMembers, useWhoami } from "../queries";
import { TEXT_LINK, TriggerLink } from "./references";
import { SessionLink } from "./session-link";

const PersonLink = ({ tenantId, principalId }: { tenantId: string; principalId: string }) => {
  const me = useWhoami(tenantId).data?.principal.principalId;
  const members = useMembers(tenantId).data;
  if (principalId === me) return "You";
  return (
    <Link to="/t/$tenantId/members" params={{ tenantId }} className={TEXT_LINK}>
      {members?.find((member) => member.principalId === principalId)?.email ?? "A person"}
    </Link>
  );
};

export const StartedBy = ({ tenantId, startedBy }: { tenantId: string; startedBy: SessionSummary["startedBy"] }) => {
  if (startedBy.kind === "Person") return <PersonLink tenantId={tenantId} principalId={startedBy.principalId} />;
  if (startedBy.kind === "Turn")
    return <SessionLink tenantId={tenantId} sessionId={startedBy.sessionId} turnId={startedBy.turnId} />;
  if (startedBy.kind === "Prebuild") return <>Prebuild</>;
  if (startedBy.kind === "Unrecognised") return <>{UNRECOGNISED_LABEL}</>;
  return <TriggerLink tenantId={tenantId} triggerId={startedBy.triggerId} />;
};
