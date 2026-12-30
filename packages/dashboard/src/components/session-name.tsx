import { Link } from "@tanstack/react-router";
import { problemCode } from "../api/port";
import { useForeman } from "../crew-queries";
import { useCrewTrail } from "../crew-trail";
import { sessionLabel } from "../fleet";
import { TEXT_LINK } from "./references";
import { Skeleton } from "./ui/skeleton";

export const SessionNameLink = ({
  tenantId,
  sessionId,
  turnId,
  subscriptionId,
  foremanOf,
}: {
  tenantId: string;
  sessionId: string;
  turnId?: string;
  subscriptionId?: string;
  foremanOf?: string;
}) => {
  const trail = useCrewTrail(subscriptionId);
  const session = useForeman(tenantId, sessionId);
  if (session.isPending) return <Skeleton className="inline-block h-4 w-20 align-middle" />;
  if (problemCode(session.error) === "NotFound") return "Deleted session";
  const title = session.data === undefined ? "Another session" : sessionLabel(session.data);
  const name = () => {
    if (foremanOf === undefined) return title;
    const [own, work] = [title.toLowerCase(), foremanOf.toLowerCase()];
    const repeats = work !== "" && (own.includes(work) || work.includes(own));
    return repeats ? "Open foreman" : `Foreman: ${title}`;
  };
  if (turnId === undefined)
    return (
      <Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }} search={trail} className={TEXT_LINK}>
        {name()}
      </Link>
    );
  return (
    <Link
      to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
      params={{ tenantId, sessionId, turnId }}
      search={trail}
      className={TEXT_LINK}
    >
      {name()}
    </Link>
  );
};

export const AboutSession = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => {
  const session = useForeman(tenantId, sessionId);
  if (session.isPending) return <Skeleton className="my-0.5 h-3 w-32" />;
  if (session.data === undefined) return "Deleted session";
  return sessionLabel(session.data);
};
