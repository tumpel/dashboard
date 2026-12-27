import { Link, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { type ReactNode, useMemo } from "react";
import type { Host, ReportedHostUsage, SessionStatus } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { StateLabel } from "../components/state-label";
import { HostStateBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { countBy, formatMib, formatTime, freeSlots, HOST_STATES, slotTotals, usageByHost } from "../fleet";
import { knownSignals } from "../limits";
import { arrange, type BrowserSort, byAmount, byText, byTime, useListSearch } from "../list-search";
import { useHosts, useHostUsage, useLimits, useSessionStatuses } from "../queries";
import { LimitNotice } from "./limit-warnings";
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

const sessionColumn = createColumnHelper<SessionStatus>();

const SESSION_MOBILE: MobileCell = { session: "primary", state: "summary" };

const SESSION_SORTS: Record<string, BrowserSort<SessionStatus>> = {
  session: { ...byText("Session", "Session"), value: ({ label }) => label },
  state: { ...byText("State", "State"), value: ({ state }) => state },
  since: { ...byTime("Since", "Running since"), value: ({ enteredAt }) => Date.parse(enteredAt) },
};

const sessionColumnsFor = (tenantId: string) => [
  sessionColumn.display({
    id: "session",
    header: "Session",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/sessions/$sessionId"
        params={{ tenantId, sessionId: row.original.sessionId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.label}
      </Link>
    ),
  }),
  sessionColumn.display({
    id: "state",
    header: "State",
    cell: ({ row }) => <StateLabel state={row.original.state} />,
  }),
  sessionColumn.display({
    id: "since",
    header: "Running since",
    cell: ({ row }) => formatTime(Date.parse(row.original.enteredAt)),
  }),
];

const SessionsTable = ({ tenantId, sessions }: { tenantId: string; sessions: SessionStatus[] }) => {
  const list = useListSearch(SESSION_SORTS, "SinceDescending", "session-");
  const columns = useMemo(() => sessionColumnsFor(tenantId), [tenantId]);
  return (
    <ListTable
      list={list}
      page={arrange(sessions, list, SESSION_SORTS, ({ label }) => label)}
      columns={columns}
      keyOf={({ sessionId }) => sessionId}
      mobileCell={SESSION_MOBILE}
      noun="session"
      hint="Search running sessions"
    />
  );
};

interface HostSlots {
  host: Host;
  usage: ReportedHostUsage | undefined;
}

const hostColumn = createColumnHelper<HostSlots>();

const HOST_MOBILE: MobileCell = { host: "primary", state: "summary" };

const HOST_SORTS: Record<string, BrowserSort<HostSlots>> = {
  host: { ...byText("Host", "Host"), value: ({ host }) => host.name },
  state: { ...byText("State", "State"), value: ({ host }) => host.state },
  slots: { ...byAmount("Free", "Free slots"), value: ({ usage }) => usage && freeSlots(usage) },
  load: { ...byAmount("Load", "Load"), value: ({ usage }) => usage?.loadAverage },
  memory: { ...byAmount("Memory", "Mem free"), value: ({ usage }) => usage?.memoryAvailableMib },
  report: { ...byTime("Report", "Last report"), value: ({ usage }) => usage?.updatedAt },
};

const hostColumnsFor = (tenantId: string) => [
  hostColumn.display({
    id: "host",
    header: "Host",
    enableHiding: false,
    cell: ({ row: { original } }) => (
      <Link
        to="/t/$tenantId/hosts/$hostId"
        params={{ tenantId, hostId: original.host.hostId }}
        className="font-medium hover:underline"
      >
        {original.host.name}
      </Link>
    ),
  }),
  hostColumn.display({
    id: "state",
    header: "State",
    cell: ({ row }) => <HostStateBadge state={row.original.host.state} />,
  }),
  hostColumn.display({
    id: "slots",
    header: "Slots cap / run / free",
    cell: ({
      row: {
        original: { host, usage },
      },
    }) => {
      if (usage !== undefined)
        return (
          <span className="font-mono text-[13px]">
            {usage.boxCapacity} / {usage.boxesRunning} / {freeSlots(usage)}
          </span>
        );
      return host.state === "Revoked" ? null : <span className="text-muted-foreground">no report yet</span>;
    },
  }),
  hostColumn.display({
    id: "load",
    header: "Load",
    cell: ({ row }) => row.original.usage?.loadAverage.toFixed(2),
  }),
  hostColumn.display({
    id: "memory",
    header: "Mem free",
    cell: ({ row: { original } }) => original.usage && formatMib(original.usage.memoryAvailableMib),
  }),
  hostColumn.display({
    id: "report",
    header: "Last report",
    cell: ({ row: { original } }) => original.usage && formatTime(original.usage.updatedAt),
  }),
];

const HostSlotsTable = ({
  tenantId,
  hosts,
  usage,
}: {
  tenantId: string;
  hosts: Host[];
  usage: ReportedHostUsage[];
}) => {
  const list = useListSearch(HOST_SORTS, "HostAscending", "host-");
  const columns = useMemo(() => hostColumnsFor(tenantId), [tenantId]);
  const byHost = usageByHost(usage);
  const rows = hosts.map((host) => ({ host, usage: byHost.get(host.hostId) }));
  return (
    <ListTable
      list={list}
      page={arrange(rows, list, HOST_SORTS, ({ host }) => host.name)}
      columns={columns}
      keyOf={({ host }) => host.hostId}
      mobileCell={HOST_MOBILE}
      noun="host"
      hint="Search hosts"
    />
  );
};

export const OverviewScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/overview" });
  const hosts = useHosts(tenantId);
  const usage = useHostUsage(tenantId);
  const statuses = useSessionStatuses(tenantId);
  const limits = useLimits(tenantId);
  const running = statuses.data?.filter(({ state }) => state === "Running");
  const header = (
    <>
      <PageHeader
        title="Overview"
        actions={
          <LimitNotice tenantId={tenantId} signals={limits.data === undefined ? [] : knownSignals(limits.data)} />
        }
      />
      {limits.isError && <ProblemBlock error={limits.error} onRetry={() => void limits.refetch()} />}
      <ResumeSetup tenantId={tenantId} />
    </>
  );
  if (hosts.data?.length === 0 && running?.length === 0) {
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
      {statuses.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : running === undefined ? (
        <ProblemBlock error={statuses.error} onRetry={() => void statuses.refetch()} />
      ) : (
        <>
          {running.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sessions running.</p>
          ) : (
            <SessionsTable tenantId={tenantId} sessions={running} />
          )}
          <div className="mt-3">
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
