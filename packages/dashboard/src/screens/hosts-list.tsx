import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { Host, ReportedHostUsage } from "../api/port";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { HostStateBadge } from "../components/status-badge";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { formatTime, freeSlots, HOST_STATES, usageByHost } from "../fleet";
import { byText, byTime, type ListSearch, useListPage, useListSearch } from "../list-search";
import { keys, useHostUsage } from "../queries";
import { EnrolHostDialog } from "./enrol-host";

interface HostRow {
  host: Host;
  usage: ReportedHostUsage | undefined;
}

const column = createColumnHelper<HostRow>();

const MOBILE_CELL: MobileCell = {
  name: "primary",
  state: "summary",
  actions: "action",
};

const RemoveHostDialog = ({ tenantId, host, onClose }: { tenantId: string; host: Host; onClose: () => void }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.removeHost(host.hostId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.host(tenantId, host.hostId) });
      void queryClient.invalidateQueries({ queryKey: keys.hosts(tenantId) });
      void queryClient.invalidateQueries({ queryKey: keys.hostUsage(tenantId) });
      toast("Host removed.");
    },
  });
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title="Remove host?"
      description={
        <>
          <p className="font-medium text-foreground wrap-anywhere">{host.name}</p>
          {host.state !== "Revoked" && <p>It is revoked first: its connection closes and its running turns fail.</p>}
          <p>Its record, labels and usage are deleted, and it leaves this list.</p>
          <p>The machine must enrol again with a new token to come back.</p>
        </>
      }
      cancelLabel="Cancel"
      confirmLabel="Remove host"
      pendingLabel="Removing..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
    />
  );
};

const SORTS = {
  name: byText("Name", "Host"),
  state: byText("State", "State"),
  report: byTime("LastReport", "Last report"),
};

const columnsFor = (tenantId: string, usageFailed: boolean, onRemove: (host: Host) => void) => [
  column.display({
    id: "name",
    header: "Host",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/hosts/$hostId"
        params={{ tenantId, hostId: row.original.host.hostId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.host.name}
      </Link>
    ),
  }),
  column.display({
    id: "state",
    header: "State",
    cell: ({ row }) => <HostStateBadge state={row.original.host.state} />,
  }),
  column.display({
    id: "version",
    header: "Version",
    cell: ({ row }) => <span className="font-mono text-dense">{row.original.host.supervisorVersion}</span>,
  }),
  column.display({
    id: "labels",
    header: "Labels",
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        {row.original.host.labels.map((label) => (
          <Badge key={label} className="max-w-full whitespace-normal break-all">
            {label}
          </Badge>
        ))}
      </span>
    ),
  }),
  column.display({
    id: "free",
    header: "Free slots",
    cell: ({ row }) => {
      if (row.original.host.state === "Revoked") return null;
      if (usageFailed) return <span className="text-muted-foreground">usage unavailable</span>;
      const usage = row.original.usage;
      if (usage === undefined) return <span className="text-muted-foreground">no report yet</span>;
      return `${freeSlots(usage)} of ${usage.boxCapacity}`;
    },
  }),
  column.display({
    id: "report",
    header: "Last report",
    cell: ({ row }) => (row.original.usage === undefined ? "" : formatTime(row.original.usage.updatedAt)),
  }),
  column.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => (
      <Button
        size="sm"
        variant="outline"
        aria-label={`Remove ${row.original.host.name}`}
        onClick={() => onRemove(row.original.host)}
      >
        Remove
      </Button>
    ),
  }),
];

const HostStates = ({ list: { state: chosen, change } }: { list: ListSearch }) => (
  <fieldset className="flex gap-1 overflow-x-auto max-sm:order-1 max-sm:w-full">
    <legend className="sr-only">Filter by state</legend>
    {[undefined, ...HOST_STATES].map((state) => (
      <Button
        key={state ?? "All"}
        size="sm"
        variant={chosen === state ? "secondary" : "ghost"}
        className="max-sm:h-11"
        aria-pressed={chosen === state}
        onClick={() => change({ state: state === undefined ? [] : [state] })}
      >
        {state ?? "All"}
      </Button>
    ))}
  </fieldset>
);

export const HostsListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/hosts" });
  const list = useListSearch(SORTS, "NameAscending");
  const state = HOST_STATES.find((known) => known === list.state);
  const query = { ...list.query, ...(state === undefined ? {} : { state }) };
  const hosts = useListPage(keys.hosts(tenantId), query, useTenantApi(tenantId).listHostPage, list);
  const usage = useHostUsage(tenantId);
  const [removing, setRemoving] = useState<Host | null>(null);
  const enrol = <Button render={<Link to="." hash="enrol" search={(search) => search} />}>Enrol a host</Button>;
  const byHost = usageByHost(usage.data ?? []);
  const columns = useMemo(() => columnsFor(tenantId, usage.isError, setRemoving), [tenantId, usage.isError]);
  const rowsOf = (items: Host[]): HostRow[] => items.map((host) => ({ host, usage: byHost.get(host.hostId) }));
  const body = () => {
    if (hosts.isError) return <ProblemBlock error={hosts.error} onRetry={() => void hosts.refetch()} />;
    if (hosts.isEmpty) {
      return (
        <EmptyState
          title="No hosts yet"
          detail="A host is a Linux machine with KVM. Enrol one with a single command."
          action={enrol}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {usage.isError && <ProblemBlock error={usage.error} onRetry={() => void usage.refetch()} />}
        <ListTable
          list={list}
          page={hosts.data && { ...hosts.data, items: rowsOf(hosts.data.items) }}
          refreshing={hosts.isPlaceholderData}
          columns={columns}
          keyOf={({ host }) => host.hostId}
          mobileCell={MOBILE_CELL}
          noun="host"
          hint="Search name or label"
          filters={<HostStates list={list} />}
        />
      </div>
    );
  };
  return (
    <>
      <PageHeader title="Hosts" actions={enrol} />
      {body()}
      <EnrolHostDialog tenantId={tenantId} />
      {removing !== null && <RemoveHostDialog tenantId={tenantId} host={removing} onClose={() => setRemoving(null)} />}
    </>
  );
};
