import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import type { Arbiter } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { ResourceTable } from "../components/resource-table";
import { TableSkeleton } from "../components/table-skeleton";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { formatTime } from "../fleet";
import { useArbiters, useSecretSets } from "../queries";
import { ArbiterPanel } from "./arbiter-form";

const PROVIDER_LABELS: Record<Arbiter["provider"], string> = {
  OpenRouter: "OpenRouter",
  TypeSafe: "TypeSafe",
  Unrecognised: UNRECOGNISED_LABEL,
};

interface ArbiterRow {
  arbiter: Arbiter;
  secretSetName: string;
}

const column = createColumnHelper<ArbiterRow>();

export const MOBILE_CELL: Record<string, "primary" | "summary" | undefined> = {
  name: "primary",
  provider: "summary",
};

export const columnsFor = (tenantId: string) => [
  column.display({
    id: "name",
    header: "Arbiter",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/harnesses/arbiters"
        params={{ tenantId }}
        search={{ arbiter: [row.original.arbiter.arbiterId] }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.arbiter.name}
      </Link>
    ),
  }),
  column.display({
    id: "provider",
    header: "Provider",
    cell: ({ row }) => (
      <Badge className="max-w-full whitespace-normal break-all">{PROVIDER_LABELS[row.original.arbiter.provider]}</Badge>
    ),
  }),
  column.display({
    id: "model",
    header: "Model",
    cell: ({ row }) => <span className="font-mono text-[13px] wrap-anywhere">{row.original.arbiter.model}</span>,
  }),
  column.display({
    id: "secretSet",
    header: "Secret set",
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/secrets/$secretSetId"
        params={{ tenantId, secretSetId: row.original.arbiter.secretSetId }}
        className="wrap-anywhere hover:underline"
      >
        {row.original.secretSetName}
      </Link>
    ),
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatTime(row.original.arbiter.updatedAt)}</span>,
  }),
];

export const ArbitersListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/harnesses/arbiters" });
  const { arbiter: openIds } = useSearch({ from: "/t/$tenantId/harnesses/arbiters" });
  const navigate = useNavigate();
  const arbiters = useArbiters(tenantId);
  const secretSets = useSecretSets(tenantId);
  const openId = openIds[0];
  const closePanel = () =>
    void navigate({ to: "/t/$tenantId/harnesses/arbiters", params: { tenantId }, search: { arbiter: [] } });
  const create = (label: string) => (
    <Button render={<Link to="/t/$tenantId/harnesses/arbiters/new" params={{ tenantId }} />}>{label}</Button>
  );
  const secretSetName = (secretSetId: string): string =>
    secretSets.data?.find((set) => set.secretSetId === secretSetId)?.name ?? secretSetId;
  const columns = useMemo(() => columnsFor(tenantId), [tenantId]);
  const rows = (arbiters.data ?? []).map((arbiter) => ({
    arbiter,
    secretSetName: secretSetName(arbiter.secretSetId),
  }));
  const body = () => {
    if (arbiters.isPending) return <TableSkeleton rows={5} />;
    if (arbiters.isError) return <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />;
    if (arbiters.data.length === 0) {
      return (
        <EmptyState
          title="No arbiters yet"
          detail="An arbiter answers a crew's question with one call to its provider, using a secret set for the key."
          action={create("Create an arbiter")}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {secretSets.isError && <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />}
        <ResourceTable
          rows={rows}
          columns={columns}
          keyOf={(row) => row.arbiter.arbiterId}
          mobileCell={MOBILE_CELL}
          noun="arbiter"
        />
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Arbiters"
        crumb={
          <Link to="/t/$tenantId/harnesses" params={{ tenantId }} className="hover:underline">
            Harnesses /
          </Link>
        }
        actions={arbiters.isSuccess && arbiters.data.length === 0 ? undefined : create("Create arbiter")}
      />
      {body()}
      {openId !== undefined && <ArbiterPanel tenantId={tenantId} arbiterId={openId} onClose={closePanel} />}
    </>
  );
};
