import { Link, useParams } from "@tanstack/react-router";
import { CalendarClockIcon } from "lucide-react";
import type { Session, TriggerStartRefused } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { RunState } from "../components/run-state";
import { ScheduleStateBadge, ScheduleTarget } from "../components/schedule-state";
import { SessionListPagination } from "../components/session-list-pagination";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatTime, personaName, repositoryLabel } from "../fleet";
import { useConnectors, useOwner, usePersonas, useRefusedStarts, useSessions, useTriggers } from "../queries";
import {
  eventLabel,
  filterSummary,
  isSchedule,
  lastRunText,
  nextRunText,
  runsOf,
  type ScheduleTrigger,
  scheduleWhenText,
  sourceLabel,
} from "../triggers";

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

const ScheduleTable = ({ tenantId, schedules }: { tenantId: string; schedules: ScheduleTrigger[] }) => (
  <Table mobile>
    <TableHeader>
      <TableRow>
        <TableHead>Name</TableHead>
        <TableHead>Schedule</TableHead>
        <TableHead>State</TableHead>
        <TableHead>Next run</TableHead>
        <TableHead>Last run</TableHead>
        <TableHead>Target</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {schedules.map((trigger) => (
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
          <TableCell label="Schedule">
            <div className="grid justify-items-start gap-0.5">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClockIcon className="size-4 text-muted-foreground" aria-hidden />
                <span className="font-mono text-xs">{scheduleWhenText(trigger.source.when)}</span>
              </span>
              {trigger.source.when.kind === "Cron" && (
                <span className="text-xs text-muted-foreground">{trigger.source.when.timeZone}</span>
              )}
            </div>
          </TableCell>
          <TableCell label="State" mobile="summary">
            <ScheduleStateBadge state={trigger.source.state} />
          </TableCell>
          <TableCell label="Next run">{nextRunText(trigger.source.state)}</TableCell>
          <TableCell label="Last run">{lastRunText(trigger.source.lastRun)}</TableCell>
          <TableCell label="Target" className="max-w-64 whitespace-normal break-words">
            <ScheduleTarget tenantId={tenantId} trigger={trigger} />
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);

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
              ? "A trigger starts a session when a GitHub or connector event matches its conditions, such as a merged pull request, or on a schedule."
              : "A trigger starts a session when a GitHub or connector event matches its conditions, or on a schedule. An Owner creates them."
          }
          action={create}
        />
      );
    }
    const schedules = triggers.data.filter(isSchedule);
    const events = triggers.data.filter((trigger) => !isSchedule(trigger));
    return (
      <div className="grid gap-3">
        {schedules.length > 0 && <ScheduleTable tenantId={tenantId} schedules={schedules} />}
        {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
        {connectors.isError && <ProblemBlock error={connectors.error} onRetry={() => void connectors.refetch()} />}
        {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
        {refused.isError && <ProblemBlock error={refused.error} onRetry={() => void refused.refetch()} />}
        {events.length > 0 && (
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
              {events.map((trigger) => (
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
        )}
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
