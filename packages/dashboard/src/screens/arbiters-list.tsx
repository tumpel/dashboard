import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import type { Arbiter } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { EmptyState } from "../components/empty-state";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { SecretSetLink } from "../components/references";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { formatTime } from "../fleet";
import { byText, byTime, useListPage, useListSearch } from "../list-search";
import { keys, useSecretSets } from "../queries";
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

const MOBILE_CELL: MobileCell = {
  name: "primary",
  provider: "summary",
};

const SORTS = { name: byText("Name", "Arbiter"), updated: byTime("Updated", "Updated") };

const columnsFor = (tenantId: string) => [
  column.display({
    id: "name",
    header: "Arbiter",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/harnesses/arbiters"
        params={{ tenantId }}
        search={(shown) => ({ ...shown, arbiter: [row.original.arbiter.arbiterId] })}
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
      <SecretSetLink
        tenantId={tenantId}
        secretSet={{ secretSetId: row.original.arbiter.secretSetId, name: row.original.secretSetName }}
      />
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
  const list = useListSearch(SORTS, "UpdatedDescending");
  const arbiters = useListPage(keys.arbiters(tenantId), list.query, useTenantApi(tenantId).listArbiterPage, list);
  const secretSets = useSecretSets(tenantId);
  const openId = openIds[0];
  const closePanel = () =>
    void navigate({
      to: "/t/$tenantId/harnesses/arbiters",
      params: { tenantId },
      search: (shown) => ({ ...shown, arbiter: [] }),
    });
  const create = (label: string) => (
    <Button render={<Link to="/t/$tenantId/harnesses/arbiters/new" params={{ tenantId }} />}>{label}</Button>
  );
  const secretSetName = (secretSetId: string): string =>
    secretSets.data?.find((set) => set.secretSetId === secretSetId)?.name ?? secretSetId;
  const columns = useMemo(() => columnsFor(tenantId), [tenantId]);
  const rowsOf = (items: Arbiter[]): ArbiterRow[] =>
    items.map((arbiter) => ({
      arbiter,
      secretSetName: secretSetName(arbiter.secretSetId),
    }));
  const body = () => {
    if (arbiters.isError) return <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />;
    if (arbiters.isEmpty) {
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
        <ListTable
          list={list}
          page={arbiters.data && { ...arbiters.data, items: rowsOf(arbiters.data.items) }}
          refreshing={arbiters.isPlaceholderData}
          columns={columns}
          keyOf={(row) => row.arbiter.arbiterId}
          mobileCell={MOBILE_CELL}
          noun="arbiter"
          hint="Search name or model"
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
        actions={arbiters.isEmpty ? undefined : create("Create arbiter")}
      />
      {body()}
      {openId !== undefined && <ArbiterPanel tenantId={tenantId} arbiterId={openId} onClose={closePanel} />}
    </>
  );
};
