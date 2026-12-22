import { useState } from "react";
import type { Session } from "../api/port";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { useClock } from "../context";
import { COST_METRIC, type CostTally, costByTurn, formatValue, sessionCost, sinceWindow } from "../metrics";
import { useMetricCatalog, useSessionPoints } from "../queries";

const dollars = (value: number): string => formatValue(value, "uUSD", "Sum");

const costText = ({ billed, notBilled, reported }: CostTally): string => {
  if (!reported) return "Not reported";
  if (notBilled === 0) return dollars(billed);
  return billed === 0
    ? `${dollars(notBilled)}, not billed`
    : `${dollars(billed)}, and ${dollars(notBilled)} not billed`;
};

export const SessionCost = ({
  tenantId,
  session,
  turnName,
}: {
  tenantId: string;
  session: Session;
  turnName: (turnId: string) => string;
}) => {
  const [openedAt] = useState(useClock());
  const until = Math.max(openedAt, session.updatedAt);
  const window = sinceWindow(session.createdAt, until, -new Date(until).getTimezoneOffset());
  const catalog = useMetricCatalog(tenantId, window);
  const reported = catalog.data?.metrics.some((entry) => entry.metric === COST_METRIC) ?? false;
  const points = useSessionPoints(tenantId, session.sessionId, COST_METRIC, window, reported);
  const failed = [catalog, points].find((read) => read.isError);
  if (failed !== undefined) return <ProblemBlock error={failed.error} onRetry={() => void failed.refetch()} />;
  if (catalog.isPending || (reported && points.isPending)) return <Skeleton className="h-16 w-full" />;
  const byTurn = costByTurn(points.data ?? []);
  if (byTurn.size === 0) return <Nothing>No cost yet. A turn reports its cost when it ends.</Nothing>;
  return (
    <>
      <p className="text-2xl font-title tabular-nums">{costText(sessionCost(byTurn.values()))}</p>
      <Rows>
        {[...byTurn].map(([turnId, tally]) => (
          <Row key={turnId} title={turnName(turnId)} aside={costText(tally)} />
        ))}
      </Rows>
    </>
  );
};
