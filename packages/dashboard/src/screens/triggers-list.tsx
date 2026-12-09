import { Link, useParams } from "@tanstack/react-router";
import type { Session, TriggerStartRefused } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { RunState } from "../components/run-state";
import { SessionListPagination } from "../components/session-list-pagination";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatTime, personaName, repositoryLabel } from "../fleet";
import { useConnectors, useOwner, usePersonas, useRefusedStarts, useSessions, useTriggers } from "../queries";
import { eventLabel, filterSummary, runsOf, sourceLabel } from "../triggers";

const LastRun = ({
  triggerId,
  sessions,
  refusals,
  hasMore,
}: {
  triggerId: string;
  sessions: Session[];
  refusals: TriggerStartRefused[];
  hasMore: boolean;
}) => {
  const last = runsOf(triggerId, sessions, refusals)[0];
  if (last === undefined)
    return <span className="text-muted-foreground">{hasMore ? "No run in loaded sessions" : "Never"}</span>;
  return (
    <div className="grid justify-items-start gap-0.5">
      <RunState run={last} />
      <span className="text-xs text-muted-foreground">{formatTime(last.at)}</span>
    </div>
  );
};

export const TriggersListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/triggers" });
  const owner = useOwner(tenantId);
  const triggers = useTriggers(tenantId);
  const personas = usePersonas(tenantId);
  const connectors = useConnectors(tenantId);
  const sessions = useSessions(tenantId);
  const refused = useRefusedStarts(tenantId, null);
  const refusalsOf = Map.groupBy(refused.data ?? [], (event) => event.triggerId);
  const create = owner ? (
    <Button asChild>
      <Link to="/t/$tenantId/triggers/new" params={{ tenantId }}>
        New trigger
      </Link>
    </Button>
  ) : null;
  const body = () => {
    if (triggers.isPending) return <TableSkeleton rows={3} />;
    if (triggers.isError) return <ProblemBlock error={triggers.error} onRetry={() => void triggers.refetch()} />;
    if (triggers.data.length === 0) {
      return (
        <EmptyState
          title="No triggers yet"
          detail={
            owner
              ? "A trigger starts a session when a GitHub or connector event matches its conditions, such as a merged pull request or a label on an issue."
              : "A trigger starts a session when a GitHub or connector event matches its conditions. An Owner creates them."
          }
          action={create}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
        {connectors.isError && <ProblemBlock error={connectors.error} onRetry={() => void connectors.refetch()} />}
        {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
        {refused.isError && <ProblemBlock error={refused.error} onRetry={() => void refused.refetch()} />}
        <Table mobile>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Event</TableHead>
              <TableHead>Filter</TableHead>
              <TableHead>Persona</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Last run</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {triggers.data.map((trigger) => (
              <TableRow key={trigger.triggerId}>
                <TableCell mobile="primary">
                  <Link
                    to="/t/$tenantId/triggers/$triggerId"
                    params={{ tenantId, triggerId: trigger.triggerId }}
                    className="font-medium hover:underline"
                  >
                    {trigger.name}
                  </Link>
                </TableCell>
                <TableCell label="Source">{sourceLabel(trigger.source, connectors.data ?? [])}</TableCell>
                <TableCell label="Event" className="font-mono text-xs break-all">
                  {eventLabel(trigger.source)}
                </TableCell>
                <TableCell label="Filter" className="max-w-80 whitespace-normal break-words">
                  {filterSummary(trigger.source)}
                </TableCell>
                <TableCell label="Persona">{personaName(personas.data ?? [], trigger.personaId)}</TableCell>
                <TableCell label="Target">
                  {trigger.sessionId === undefined ? (
                    trigger.source.kind === "Connector" && trigger.source.repository !== undefined ? (
                      `New session on ${repositoryLabel(trigger.source.repository)}`
                    ) : (
                      "New session"
                    )
                  ) : (
                    <Link
                      to="/t/$tenantId/sessions/$sessionId"
                      params={{ tenantId, sessionId: trigger.sessionId }}
                      className="font-mono text-xs hover:underline"
                    >
                      {trigger.sessionId}
                    </Link>
                  )}
                </TableCell>
                <TableCell mobile="summary">
                  <LastRun
                    triggerId={trigger.triggerId}
                    sessions={sessions.data ?? []}
                    hasMore={sessions.hasNextPage}
                    refusals={refusalsOf.get(trigger.triggerId) ?? []}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <SessionListPagination sessions={sessions} />
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Triggers"
        actions={triggers.isSuccess && triggers.data.length === 0 ? undefined : (create ?? undefined)}
      />
      {body()}
    </>
  );
};
