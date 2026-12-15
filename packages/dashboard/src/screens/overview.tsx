import { Link, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Host, ReportedHostUsage, Session } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { SessionListPagination } from "../components/session-list-pagination";
import { HostStateBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import {
  countBy,
  formatMib,
  formatTime,
  freeSlots,
  HOST_STATES,
  isOpenSession,
  SESSION_STATES,
  sessionHostName,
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

const SessionsTile = ({ sessions, hasMore }: { sessions: Session[]; hasMore: boolean }) => {
  const counts = countBy(sessions, (session) => session.state);
  const open = sessions.filter(isOpenSession).length;
  return (
    <>
      <span className="text-2xl font-semibold">
        {open} open{hasMore ? " in loaded sessions" : ""}
      </span>
      <span className="flex flex-wrap gap-x-3 text-[13px] text-muted-foreground">
        {SESSION_STATES.filter((state) => counts.has(state)).map((state) => (
          <span key={state}>
            {state} {counts.get(state)}
          </span>
        ))}
      </span>
    </>
  );
};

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

const Breakdown = ({ title, counts }: { title: string; counts: Map<string, number> }) => (
  <Card>
    <CardHeader>
      <CardTitle>{title}</CardTitle>
    </CardHeader>
    <CardContent>
      {counts.size === 0 ? (
        <p className="text-sm text-muted-foreground">No sessions yet. Start one once a host is Online.</p>
      ) : (
        <ul className="grid gap-1 text-sm">
          {[...counts].map(([name, count]) => (
            <li key={name} className="flex justify-between gap-2">
              <span className="font-mono text-[13px]">{name}</span>
              <span className="font-semibold">{count}</span>
            </li>
          ))}
        </ul>
      )}
    </CardContent>
  </Card>
);

export const OverviewScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/overview" });
  const hosts = useHosts(tenantId);
  const usage = useHostUsage(tenantId);
  const sessions = useSessions(tenantId);
  const header = (
    <>
      <PageHeader title="Overview" />
      <ResumeSetup tenantId={tenantId} />
    </>
  );
  if (hosts.data?.length === 0 && sessions.data?.length === 0) {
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
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
        <Tile label="Sessions" busy={sessions.isPending}>
          {sessions.isPending ? (
            <TileSkeleton />
          ) : sessions.data === undefined ? (
            <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />
          ) : (
            <>
              <SessionsTile sessions={sessions.data} hasMore={sessions.hasNextPage} />
              <SessionListPagination sessions={sessions} />
            </>
          )}
        </Tile>
      </div>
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
      {sessions.data !== undefined && (
        <div className="mt-8 grid gap-3 md:grid-cols-2">
          <Breakdown
            title={sessions.hasNextPage ? "Loaded sessions by host" : "Sessions by host"}
            counts={countBy(sessions.data, (session) => sessionHostName(hosts.data ?? [], session))}
          />
          <Breakdown
            title={sessions.hasNextPage ? "Loaded sessions by harness" : "Sessions by harness"}
            counts={countBy(sessions.data, (session) => `${session.harness} ${session.harnessVersion}`)}
          />
        </div>
      )}
    </>
  );
};
