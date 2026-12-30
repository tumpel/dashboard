import { Link } from "@tanstack/react-router";
import { problemCode } from "../api/port";
import { useCrewTrail } from "../crew-trail";
import { sessionLabel } from "../fleet";
import { cn } from "../lib";
import { useSession } from "../queries";
import { TEXT_LINK } from "./references";
import { Skeleton } from "./ui/skeleton";

export const SessionLink = ({
  tenantId,
  sessionId,
  turnId,
  subscriptionId,
  label = (title) => title,
}: {
  tenantId: string;
  sessionId: string;
  turnId?: string;
  subscriptionId?: string;
  label?: (title: string) => string;
}) => {
  const search = useCrewTrail(subscriptionId);
  const session = useSession(tenantId, sessionId);
  if (session.isPending) return <Skeleton className="inline-block h-4 w-20 align-middle" />;
  if (problemCode(session.error) === "NotFound") return "Deleted session";
  const text = session.data === undefined ? "Another session" : label(sessionLabel(session.data));
  const className = cn(TEXT_LINK, "wrap-anywhere");
  if (turnId === undefined)
    return (
      <Link
        to="/t/$tenantId/sessions/$sessionId"
        params={{ tenantId, sessionId }}
        search={search}
        className={className}
      >
        {text}
      </Link>
    );
  return (
    <Link
      to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
      params={{ tenantId, sessionId, turnId }}
      search={search}
      className={className}
    >
      {text}
    </Link>
  );
};
