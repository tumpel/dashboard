import { type ReactNode, useState } from "react";
import type { SessionSummary } from "../api/port";
import { Nothing } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { StartupWaterfall } from "../components/startup-waterfall";
import { Skeleton } from "../components/ui/skeleton";
import { useClock } from "../context";
import { sinceWindow, waterfalls } from "../metrics";
import { useMetricCatalog, useSessionPoints } from "../queries";

const PHASE_METRIC = "turn.phase";
const STARTUP_METRIC = "turn.startup";

export const SessionStartup = ({
  tenantId,
  session,
  turnLink,
}: {
  tenantId: string;
  session: SessionSummary;
  turnLink: (turnId: string) => ReactNode;
}) => {
  const [openedAt] = useState(useClock());
  const until = Math.max(openedAt, session.updatedAt);
  const window = sinceWindow(session.createdAt, until, -new Date(until).getTimezoneOffset());
  const catalog = useMetricCatalog(tenantId, window);
  const reported = catalog.data?.metrics.some((entry) => entry.metric === PHASE_METRIC) ?? false;
  const phases = useSessionPoints(tenantId, session.sessionId, PHASE_METRIC, window, reported);
  const startups = useSessionPoints(tenantId, session.sessionId, STARTUP_METRIC, window, reported);
  const failed = [catalog, phases, startups].find((read) => read.isError);
  if (failed !== undefined) return <ProblemBlock error={failed.error} onRetry={() => void failed.refetch()} />;
  if (catalog.isPending || (reported && (phases.isPending || startups.isPending)))
    return <Skeleton className="h-16 w-full" />;
  const turns = waterfalls(phases.data ?? [], startups.data ?? []);
  if (turns.length === 0) return <Nothing>No startup times yet. A turn reports them once it has started.</Nothing>;
  return <StartupWaterfall turns={turns} labelOf={turnLink} />;
};
