import { Link, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Host, ReportedHostUsage, SessionSummary } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { ListPagination } from "../components/list-pagination";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { StateLabel } from "../components/state-label";
import { HostStateBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import {
  countBy,
  formatMib,
  formatTime,
  freeSlots,
  HOST_STATES,
  sessionHostName,
  sessionLabel,
  slotTotals,
  usageByHost,
} from "../fleet";
import { useHosts, useHostUsage, useSessions } from "../queries";
import { MetricTiles } from "./metric-tiles";
import { ResumeSetup } from "./resume-setup";

const Tile = ({ label, children, busy }: { label: string; children: ReactNode; busy: boolean }) => (
  <Card aria-busy={busy} className="min-h-28">
    <CardContent className="grid gap-1">
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      {children}
    </CardContent>
  </Card>
);

const TileSkeleton = () => (
  <>
    <Skeleton className="h-7 w-24" />
    <Skeleton className="h-4 w-40" />
  </>
);

const HostsTile = ({ tenantId, hosts }: { tenantId: string; hosts: Host[] }) => {
  const counts = countBy(hosts, (host) => host.state);
  const live = hosts.filter((host) => host.state !== "Revoked").length;
  return (
    <>
      <Link
        to="/t/$tenantId/hosts"
        params={{ tenantId }}
        search={{ state: ["Online"] }}
        className="text-2xl font-semibold hover:underline"
      >
        {counts.get("Online") ?? 0} of {live} up
      </Link>
      <span className="flex flex-wrap gap-x-3 text-[13px] text-muted-foreground">
        {HOST_STATES.map((state) => (
          <Link
            key={state}
            to="/t/$tenantId/hosts"
            params={{ tenantId }}
            search={{ state: [state] }}
            className="hover:underline"
          >
            {state} {counts.get(state) ?? 0}
          </Link>
        ))}
      </span>
    </>
  );
};

const SlotsTile = ({ tenantId, usage }: { tenantId: string; usage: ReportedHostUsage[] }) => {
  const totals = slotTotals(usage);
  return (
    <>
      <Link
        to="/t/$tenantId/hosts"
        params={{ tenantId }}
        search={{ state: [] }}
        className="text-2xl font-semibold hover:underline"
      >
        {totals.free} free
      </Link>
      <span className="text-[13px] text-muted-foreground">
        of {totals.capacity}, {totals.running} running
      </span>
      <span className="text-[13px] text-muted-foreground">over {totals.reporting} reporting hosts</span>
    </>
  );
};

const SessionsTable = ({
  tenantId,
  sessions,
  hosts,
}: {
  tenantId: string;
  sessions: SessionSummary[];
  hosts: readonly Host[];
}) => (
  <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Session</TableHead>
          <TableHead>State</TableHead>
          <TableHead>Host</TableHead>
          <TableHead>Updated</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sessions.map((session) => (
          <TableRow key={session.sessionId}>
            <TableCell data-mobile="primary">
              <Link
                to="/t/$tenantId/sessions/$sessionId"
                params={{ tenantId, sessionId: session.sessionId }}
                className="font-medium wrap-anywhere hover:underline"
              >
                {sessionLabel(session)}
              </Link>
            </TableCell>
            <TableCell data-mobile="summary">
              <StateLabel state={session.state} />
            </TableCell>
            <TableCell data-label="Host">{sessionHostName(hosts, session)}</TableCell>
            <TableCell data-label="Updated">{formatTime(session.updatedAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

const HostSlotsTable = ({
  tenantId,
  hosts,
  usage,
}: {
  tenantId: string;
  hosts: Host[];
  usage: ReportedHostUsage[];
}) => {
  const byHost = usageByHost(usage);
  return (
    <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Host</TableHead>
            <TableHead>State</TableHead>
            <TableHead>Slots cap / run / free</TableHead>
            <TableHead>Load</TableHead>
            <TableHead>Mem free</TableHead>
            <TableHead>Last report</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {hosts.map((host) => {
            const row = byHost.get(host.hostId);
            return (
              <TableRow key={host.hostId}>
                <TableCell data-mobile="primary">
                  <Link
                    to="/t/$tenantId/hosts/$hostId"
                    params={{ tenantId, hostId: host.hostId }}
                    className="font-medium hover:underline"
                  >
                    {host.name}
                  </Link>
                </TableCell>
                <TableCell data-mobile="summary">
                  <HostStateBadge state={host.state} />
                </TableCell>
                {row === undefined ? (
                  <TableCell data-mobile="full" colSpan={4} className="text-muted-foreground">
                    {host.state === "Revoked" ? "" : "no report yet"}
                  </TableCell>
                ) : (
                  <>
                    <TableCell data-label="Slots cap / run / free" className="font-mono text-[13px]">
                      {row.boxCapacity} / {row.boxesRunning} / {freeSlots(row)}
                    </TableCell>
                    <TableCell data-label="Load">{row.loadAverage.toFixed(2)}</TableCell>
                    <TableCell data-label="Mem free">{formatMib(row.memoryAvailableMib)}</TableCell>
                    <TableCell data-label="Last report">{formatTime(row.updatedAt)}</TableCell>
                  </>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

export const OverviewScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/overview" });
  const hosts = useHosts(tenantId);
  const usage = useHostUsage(tenantId);
  const sessions = useSessions(tenantId, { state: "Running" });
  const header = (
    <>
      <PageHeader title="Overview" />
      <ResumeSetup tenantId={tenantId} />
    </>
  );
  if (hosts.data?.length === 0 && sessions.data?.length === 0 && !sessions.hasNextPage) {
    return (
      <>
        {header}
        <EmptyState
          title="No hosts yet"
          detail="Enrol a Linux machine with KVM and sessions can run on it."
          action={
            <Button render={<Link to="/t/$tenantId/hosts" params={{ tenantId }} search={{ state: [] }} hash="enrol" />}>
              Enrol a host
            </Button>
          }
        />
      </>
    );
  }
  return (
    <>
      {header}
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile label="Hosts" busy={hosts.isPending}>
          {hosts.isPending ? (
            <TileSkeleton />
          ) : hosts.isError ? (
            <ProblemBlock error={hosts.error} onRetry={() => void hosts.refetch()} />
          ) : (
            <HostsTile tenantId={tenantId} hosts={hosts.data} />
          )}
        </Tile>
        <Tile label="Box slots" busy={usage.isPending}>
          {usage.isPending ? (
            <TileSkeleton />
          ) : usage.isError ? (
            <ProblemBlock error={usage.error} onRetry={() => void usage.refetch()} />
          ) : (
            <SlotsTile tenantId={tenantId} usage={usage.data} />
          )}
        </Tile>
      </div>
      <h2 className="mt-8 mb-3 text-[17px] font-semibold">Running sessions</h2>
      {sessions.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : sessions.data === undefined ? (
        <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />
      ) : (
        <>
          {sessions.data.length === 0 ? (
            sessions.hasNextPage ? null : (
              <p className="text-sm text-muted-foreground">No sessions running.</p>
            )
          ) : (
            <SessionsTable tenantId={tenantId} sessions={sessions.data} hosts={hosts.data ?? []} />
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ListPagination list={sessions} />
            <span className="text-xs text-muted-foreground">Newest first.</span>
            <Button
              variant="outline"
              size="sm"
              render={
                <Link
                  to="/t/$tenantId/sessions"
                  params={{ tenantId }}
                  search={{ state: [], hostId: [], trigger: [], personaId: [], q: [] }}
                />
              }
            >
              Open all sessions
            </Button>
          </div>
        </>
      )}
      <h2 className="mt-8 mb-3 text-[17px] font-semibold">Metrics</h2>
      <MetricTiles tenantId={tenantId} />
      <h2 className="mt-8 mb-3 text-[17px] font-semibold">Hosts and box slots</h2>
      {hosts.isPending || usage.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : hosts.isError ? (
        <ProblemBlock error={hosts.error} onRetry={() => void hosts.refetch()} />
      ) : (
        <HostSlotsTable tenantId={tenantId} hosts={hosts.data} usage={usage.data ?? []} />
      )}
    </>
  );
};
