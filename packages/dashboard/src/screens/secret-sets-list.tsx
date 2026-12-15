import { Link, useParams } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { Columns3Icon } from "lucide-react";
import { useMemo, useState } from "react";
import type { SecretKey, SecretSet } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { expiryDate, soonestExpiry } from "../fleet";
import { usePersonas, useSecretSets } from "../queries";
import { ConfigImport } from "./config-import";

const credentialLabel = (key: SecretKey): string => {
  if (key.kind === "ApiKey") return `${key.provider} key`;
  if (key.kind === "SubscriptionToken") return `${key.provider} token`;
  if (key.kind === "Unrecognised") return UNRECOGNISED_LABEL;
  return key.name;
};

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

interface SecretSetRow {
  secretSet: SecretSet;
  usedBy: number | undefined;
}

const column = createColumnHelper<SecretSetRow>();

const MOBILE_CELL: Record<string, "primary" | "summary" | undefined> = {
  name: "primary",
  expiry: "summary",
};

const columnsFor = (tenantId: string, now: number) => [
  column.display({
    id: "name",
    header: "Secret set",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/secrets/$secretSetId"
        params={{ tenantId, secretSetId: row.original.secretSet.secretSetId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.secretSet.name}
      </Link>
    ),
  }),
  column.display({
    id: "members",
    header: "Members",
    cell: ({ row }) => <span className="whitespace-nowrap">{row.original.secretSet.keys.length}</span>,
  }),
  column.display({
    id: "credentials",
    header: "Credentials",
    cell: ({ row }) => {
      const credentials = row.original.secretSet.keys.filter((key) => key.kind !== "Variable");
      if (credentials.length === 0) return <span className="text-muted-foreground">none</span>;
      return <span className="text-xs wrap-anywhere">{credentials.map(credentialLabel).join(", ")}</span>;
    },
  }),
  column.display({
    id: "expiry",
    header: "Soonest expiry",
    cell: ({ row }) => {
      const soonest = soonestExpiry(row.original.secretSet);
      if (soonest === undefined) return null;
      return Date.parse(soonest) <= now ? (
        <Badge variant="destructive">Expired {expiryDate(soonest)}</Badge>
      ) : (
        <span className="whitespace-nowrap">{expiryDate(soonest)}</span>
      );
    },
  }),
  column.display({
    id: "usedBy",
    header: "Used by",
    cell: ({ row }) => {
      if (row.original.usedBy === undefined) return <span className="text-muted-foreground">unavailable</span>;
      if (row.original.usedBy === 0) return <span className="text-muted-foreground">none</span>;
      return <span className="whitespace-nowrap">{plural(row.original.usedBy, "persona", "personas")}</span>;
    },
  }),
];

const SecretSetTable = ({ tenantId, rows, now }: { tenantId: string; rows: SecretSetRow[]; now: number }) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo(() => columnsFor(tenantId, now), [tenantId, now]);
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
          {rows.length} {rows.length === 1 ? "secret set" : "secret sets"}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="ml-auto">
              <Columns3Icon aria-hidden /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {table
              .getAllLeafColumns()
              .filter((leaf) => leaf.getCanHide() && typeof leaf.columnDef.header === "string")
              .map((leaf) => (
                <DropdownMenuCheckboxItem
                  key={leaf.id}
                  checked={leaf.getIsVisible()}
                  onCheckedChange={(checked) => leaf.toggleVisibility(checked === true)}
                >
                  {String(leaf.columnDef.header)}
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Table mobile wrapClassName="sm:max-h-[70dvh] sm:overflow-y-auto">
        <TableHeader className="sticky top-0 z-10">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.original.secretSet.secretSetId}>
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  label={typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined}
                  mobile={MOBILE_CELL[cell.column.id]}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

const TableSkeleton = () => (
  <div aria-busy className="grid gap-2 rounded-lg border bg-card p-3">
    {[0, 1, 2, 3, 4].map((row) => (
      <Skeleton key={row} className="h-7 w-full" />
    ))}
  </div>
);

export const SecretSetsListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/secrets" });
  const secretSets = useSecretSets(tenantId);
  const personas = usePersonas(tenantId);
  const now = Date.now();
  const create = (label: string) => (
    <Button asChild>
      <Link to="/t/$tenantId/secrets/new" params={{ tenantId }}>
        {label}
      </Link>
    </Button>
  );
  const rows = (secretSets.data ?? []).map((secretSet) => ({
    secretSet,
    usedBy: personas.data?.filter((persona) => persona.secretSetId === secretSet.secretSetId).length,
  }));
  const body = () => {
    if (secretSets.isPending) return <TableSkeleton />;
    if (secretSets.isError) {
      return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
    }
    if (secretSets.data.length === 0) {
      return (
        <EmptyState
          title="No secret sets yet"
          detail="A secret set holds the provider credentials and variables a persona's sessions get."
          action={create("Create a secret set")}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
        <SecretSetTable tenantId={tenantId} rows={rows} now={now} />
        <p className="text-sm text-muted-foreground">
          Values are never shown. The API returns names, kinds, providers and expiries only.
        </p>
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Secret sets"
        actions={secretSets.isSuccess && secretSets.data.length === 0 ? undefined : create("Create secret set")}
      />
      {body()}
      <ConfigImport tenantId={tenantId} />
    </>
  );
};
