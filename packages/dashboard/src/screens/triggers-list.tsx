import { Link, useParams } from "@tanstack/react-router";
import { CalendarClockIcon } from "lucide-react";
import type { SessionSummary, TriggerStartRefused, TriggerSummary } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { ListPagination } from "../components/list-pagination";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { PersonaLink, RepositoryLink, TEXT_LINK, TriggerFilter, TriggerSourceLabel } from "../components/references";
import { RunState } from "../components/run-state";
import { ScheduleStateBadge, ScheduleTarget } from "../components/schedule-state";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatTime } from "../fleet";
import { useConnectors, useOwner, usePersonas, useRefusedStarts, useSessions, useTriggers } from "../queries";
import {
  eventLabel,
  isSchedule,
  lastRunText,
  nextRunText,
  runsOf,
  type ScheduleTrigger,
  scheduleWhenText,
} from "../triggers";

const LastRun = ({
  tenantId,
  triggerId,
  sessions,
  refusals,
  hasMore,
}: {
  tenantId: string;
  triggerId: string;
  sessions: SessionSummary[];
  refusals: TriggerStartRefused[];
  hasMore: boolean;
}) => {
  const last = runsOf(triggerId, sessions, refusals)[0];
  if (last === undefined)
    return <span className="text-muted-foreground">{hasMore ? "No run in loaded sessions" : "Never"}</span>;
  return (
    <div className="grid justify-items-start gap-0.5">
      <RunState run={last} />
      {last.kind === "Session" ? (
        <Link
          to="/t/$tenantId/sessions/$sessionId"
          params={{ tenantId, sessionId: last.session.sessionId }}
          className={`text-xs ${TEXT_LINK}`}
        >
          {formatTime(last.at)}
        </Link>
      ) : (
        <span className="text-xs text-muted-foreground">{formatTime(last.at)}</span>
      )}
    </div>
  );
};

const ScheduleTable = ({ tenantId, schedules }: { tenantId: string; schedules: ScheduleTrigger<TriggerSummary>[] }) => (
  <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
    <Table>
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
            <TableCell data-mobile="primary">
              <Link
                to="/t/$tenantId/triggers/$triggerId"
                params={{ tenantId, triggerId: trigger.triggerId }}
                className="font-medium wrap-anywhere hover:underline"
              >
                {trigger.name}
              </Link>
            </TableCell>
            <TableCell data-label="Schedule">
              <div className="grid justify-items-start gap-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="font-mono text-xs break-all">{scheduleWhenText(trigger.source.when)}</span>
                </span>
                {trigger.source.when.kind === "Cron" && (
                  <span className="text-xs text-muted-foreground wrap-anywhere">{trigger.source.when.timeZone}</span>
                )}
              </div>
            </TableCell>
            <TableCell data-label="State" data-mobile="summary">
              <ScheduleStateBadge state={trigger.source.state} />
            </TableCell>
            <TableCell data-label="Next run">{nextRunText(trigger.source.state)}</TableCell>
            <TableCell data-label="Last run">{lastRunText(trigger.source.lastRun)}</TableCell>
            <TableCell data-label="Target" className="max-w-64 whitespace-normal break-words">
              <span>
                <ScheduleTarget tenantId={tenantId} trigger={trigger} />
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

const EventTable = ({ tenantId, events }: { tenantId: string; events: TriggerSummary[] }) => {
  const personas = usePersonas(tenantId);
  const connectors = useConnectors(tenantId);
  const sessions = useSessions(tenantId);
  const refused = useRefusedStarts(tenantId, null);
  const refusalsOf = Map.groupBy(refused.data ?? [], (event) => event.triggerId);
  return (
    <>
      {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
      {connectors.isError && <ProblemBlock error={connectors.error} onRetry={() => void connectors.refetch()} />}
      {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
      {refused.isError && <ProblemBlock error={refused.error} onRetry={() => void refused.refetch()} />}
      <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
        <Table>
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
                <TableCell data-mobile="primary">
                  <Link
                    to="/t/$tenantId/triggers/$triggerId"
                    params={{ tenantId, triggerId: trigger.triggerId }}
                    className="font-medium wrap-anywhere hover:underline"
                  >
                    {trigger.name}
                  </Link>
                </TableCell>
                <TableCell data-label="Source">
                  <TriggerSourceLabel tenantId={tenantId} source={trigger.source} connectors={connectors.data ?? []} />
                </TableCell>
                <TableCell data-label="Event" className="font-mono text-xs break-all">
                  {eventLabel(trigger.source)}
                </TableCell>
                <TableCell data-label="Filter" className="max-w-80 whitespace-normal break-words">
                  <span>
                    <TriggerFilter source={trigger.source} />
                  </span>
                </TableCell>
                <TableCell data-label="Persona">
                  <PersonaLink tenantId={tenantId} personaId={trigger.personaId} />
                </TableCell>
                <TableCell data-label="Target">
                  {trigger.sessionId === undefined ? (
                    trigger.source.kind === "Connector" && trigger.source.repository !== undefined ? (
                      <span>
                        New session on <RepositoryLink repository={trigger.source.repository} />
                      </span>
                    ) : (
                      "New session"
                    )
                  ) : (
                    <Link
                      to="/t/$tenantId/sessions/$sessionId"
                      params={{ tenantId, sessionId: trigger.sessionId }}
                      className="font-mono text-xs break-all hover:underline"
                    >
                      {trigger.sessionId}
                    </Link>
                  )}
                </TableCell>
                <TableCell data-mobile="summary">
                  <LastRun
                    tenantId={tenantId}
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
      </div>
      <ListPagination list={sessions} />
    </>
  );
};

export const TriggersListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/triggers" });
  const owner = useOwner(tenantId);
  const triggers = useTriggers(tenantId);
  const create = owner ? (
    <Button render={<Link to="/t/$tenantId/triggers/new" params={{ tenantId }} />}>New trigger</Button>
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
        {events.length > 0 && <EventTable tenantId={tenantId} events={events} />}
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
