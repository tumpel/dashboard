import { Link, useParams } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import type { Crew } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ColumnsMenu } from "../components/columns-menu";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { TableSkeleton } from "../components/table-skeleton";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatTime, personaName } from "../fleet";
import { useArbiters, useCrews, usePersonas } from "../queries";

interface CrewRow {
  crew: Crew;
  foremanName: string;
  pickerLabel: string;
}

const column = createColumnHelper<CrewRow>();

const MOBILE_CELL: Record<string, "primary" | "summary" | undefined> = {
  name: "primary",
  picker: "summary",
};

const columnsFor = (tenantId: string) => [
  column.display({
    id: "name",
    header: "Crew",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/personas/crews/$crewId"
        params={{ tenantId, crewId: row.original.crew.crewId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.crew.name}
      </Link>
    ),
  }),
  column.display({
    id: "foreman",
    header: "Foreman",
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/personas/$personaId"
        params={{ tenantId, personaId: row.original.crew.foremanPersonaId }}
        search={{ file: [] }}
        className="wrap-anywhere hover:underline"
      >
        {row.original.foremanName}
      </Link>
    ),
  }),
  column.display({
    id: "members",
    header: "Members",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        {row.original.crew.members.length} {row.original.crew.members.length === 1 ? "member" : "members"}
      </span>
    ),
  }),
  column.display({
    id: "picker",
    header: "Picks between",
    cell: ({ row }) => (
      <Badge className="max-w-full whitespace-normal break-all">{row.original.pickerLabel}</Badge>
    ),
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatTime(row.original.crew.updatedAt)}</span>,
  }),
];

const CrewTable = ({ tenantId, rows }: { tenantId: string; rows: CrewRow[] }) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo(() => columnsFor(tenantId), [tenantId]);
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "crew" : "crews"}
        </span>
        <ColumnsMenu table={table} />
      </div>
      <div
        data-mobile-table="true"
        className="w-full overflow-x-auto rounded-lg border bg-card sm:max-h-[70dvh] sm:overflow-y-auto"
      >
        <Table>
          <TableHeader className="sticky top-0 z-10">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.original.crew.crewId}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    data-label={
                      typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined
                    }
                    data-mobile={MOBILE_CELL[cell.column.id]}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export const CrewsListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/personas/crews" });
  const crews = useCrews(tenantId);
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const create = (label: string) => (
    <Button render={<Link to="/t/$tenantId/personas/crews/new" params={{ tenantId }} />}>{label}</Button>
  );
  const pickerLabel = (crew: Crew): string => {
    if (crew.picker.kind === "Foreman") return "Foreman";
    if (crew.picker.kind !== "Arbiter") return UNRECOGNISED_LABEL;
    return (
      arbiters.data?.find((arbiter) => arbiter.arbiterId === crew.picker.arbiterId)?.name ?? crew.picker.arbiterId
    );
  };
  const rows = (crews.data ?? []).map((crew) => ({
    crew,
    foremanName: personaName(personas.data ?? [], crew.foremanPersonaId),
    pickerLabel: pickerLabel(crew),
  }));
  const body = () => {
    if (crews.isPending) return <TableSkeleton rows={5} />;
    if (crews.isError) return <ProblemBlock error={crews.error} onRetry={() => void crews.refetch()} />;
    if (crews.data.length === 0) {
      return (
        <EmptyState
          title="No crews yet"
          detail="A crew is a foreman persona plus member personas with their models. It picks the arbiter that rules between them, or lets the foreman decide."
          action={create("Create a crew")}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
        {arbiters.isError && <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />}
        <CrewTable tenantId={tenantId} rows={rows} />
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Crews"
        crumb={
          <Link to="/t/$tenantId/personas" params={{ tenantId }} className="hover:underline">
            Personas /
          </Link>
        }
        actions={crews.isSuccess && crews.data.length === 0 ? undefined : create("Create crew")}
      />
      {body()}
    </>
  );
};
