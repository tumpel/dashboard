import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import type { HarnessCatalogEntry, ReleaseManifest } from "../api/port";
import { HARNESS_LABELS } from "../catalog";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Badge } from "../components/ui/badge";
import { useTenantApi } from "../context";
import { byText, useListPage, useListSearch } from "../list-search";
import { keys } from "../queries";

const releasedArchitectures = (
  release: ReleaseManifest,
  harness: HarnessCatalogEntry["harness"],
  harnessVersion: string,
): string[] =>
  release.images
    .filter((image) => image.harness === harness && image.harnessVersion === harnessVersion)
    .map((image) => image.architecture);

export const ReleaseCell = ({
  release,
  entry,
}: {
  release: UseQueryResult<ReleaseManifest>;
  entry: HarnessCatalogEntry;
}) => {
  if (release.isPending) return <span className="text-muted-foreground">...</span>;
  if (release.isError) return <span className="text-muted-foreground">release unavailable</span>;
  const architectures = releasedArchitectures(release.data, entry.harness, entry.harnessVersion);
  if (architectures.length === 0)
    return (
      <Badge variant="outline" className="tint [--c:var(--fabric-warn)]">
        Not in release
      </Badge>
    );
  return <span>{architectures.join(", ")}</span>;
};

const column = createColumnHelper<HarnessCatalogEntry>();

const SORTS = { harness: byText("Harness", "Harness") };

const MOBILE_CELL: MobileCell = { harness: "primary", version: "summary" };

const columnsFor = (release: UseQueryResult<ReleaseManifest>) => [
  column.display({
    id: "harness",
    header: "Harness",
    enableHiding: false,
    cell: ({ row }) => <span className="font-medium">{HARNESS_LABELS[row.original.harness]}</span>,
  }),
  column.display({
    id: "version",
    header: "Version",
    cell: ({ row }) => <span className="font-mono text-[13px]">{row.original.harnessVersion}</span>,
  }),
  column.display({
    id: "credentials",
    header: "Credentials",
    cell: ({ row }) => (
      <span className="text-xs">
        {row.original.credentials.map(({ kind, provider }) => `${provider} ${kind}`).join(", ")}
      </span>
    ),
  }),
  column.display({
    id: "release",
    header: "Current release",
    cell: ({ row }) => <ReleaseCell release={release} entry={row.original} />,
  }),
];

export const HarnessesScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/harnesses" });
  const api = useTenantApi(tenantId);
  const list = useListSearch(SORTS, "HarnessAscending");
  const catalog = useListPage(keys.harnessCatalog(tenantId), list.query, api.listHarnessPage, list);
  const release = useQuery({ queryKey: keys.release(tenantId), queryFn: () => api.currentRelease() });
  const columns = useMemo(() => columnsFor(release), [release]);
  const body = () => {
    if (catalog.isError) return <ProblemBlock error={catalog.error} onRetry={() => void catalog.refetch()} />;
    return (
      <div className="grid gap-3">
        {release.isError && (
          <ProblemBlock error={release.error} onRetry={() => void release.refetch()} className="text-sm" />
        )}
        <ListTable
          list={list}
          page={catalog.data}
          refreshing={catalog.isPlaceholderData}
          columns={columns}
          keyOf={({ harness, harnessVersion }) => `${harness}-${harnessVersion}`}
          mobileCell={MOBILE_CELL}
          noun="harness"
          plural="harnesses"
          hint="Search harness"
        />
        {release.isSuccess && (
          <p className="text-xs text-muted-foreground">
            Current release {release.data.releaseVersion}. A version it carries no image of cannot start sessions.
          </p>
        )}
      </div>
    );
  };
  return (
    <>
      <PageHeader title="Harnesses" />
      <p className="mb-3 text-sm text-muted-foreground">
        The harnesses a persona can run and the version of each in the catalog.
      </p>
      {body()}
    </>
  );
};
