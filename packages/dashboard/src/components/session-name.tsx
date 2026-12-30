import { Link } from "@tanstack/react-router";
import { problemCode } from "../api/port";
import { useForeman } from "../crew-queries";
import { sessionLabel } from "../fleet";
import { TEXT_LINK } from "./references";
import { Skeleton } from "./ui/skeleton";
import { WorkItemLabel } from "./work-item";

export const SessionNameLink = ({
  tenantId,
  sessionId,
  turnId,
}: {
  tenantId: string;
  sessionId: string;
  turnId?: string;
}) => {
  const session = useForeman(tenantId, sessionId);
  if (session.isPending) return <Skeleton className="inline-block h-4 w-20 align-middle" />;
  if (problemCode(session.error) === "NotFound") return "Deleted session";
  const name = session.data === undefined ? "Another session" : sessionLabel(session.data);
  if (turnId === undefined)
    return (
      <Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }} className={TEXT_LINK}>
        {name}
      </Link>
    );
  return (
    <Link
      to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
      params={{ tenantId, sessionId, turnId }}
      className={TEXT_LINK}
    >
      {name}
    </Link>
  );
};

export const AboutSession = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => {
  const session = useForeman(tenantId, sessionId);
  if (session.isPending) return <Skeleton className="my-0.5 h-3 w-32" />;
  if (session.data === undefined) return "Deleted session";
  const { spineItem } = session.data;
  return (
    <>
      <span className={spineItem === undefined ? "truncate" : "shrink-0 pr-2"}>{sessionLabel(session.data)}</span>
      {spineItem !== undefined && <WorkItemLabel address={spineItem} />}
    </>
  );
};
