import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { HarnessCatalogEntry, ReleaseManifest } from "../api/port";
import { HARNESS_LABELS } from "../catalog";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { TableSkeleton } from "../components/table-skeleton";
import { Badge } from "../components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTenantApi } from "../context";
import { keys, useHarnessCatalog } from "../queries";

const releasedArchitectures = (
  release: ReleaseManifest,
  harness: HarnessCatalogEntry["harness"],
  harnessVersion: string,
): string[] =>
  release.images
    .filter((image) => image.harness === harness && image.harnessVersion === harnessVersion)
    .map((image) => image.architecture);

const ReleaseCell = ({ release, entry }: { release: UseQueryResult<ReleaseManifest>; entry: HarnessCatalogEntry }) => {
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

const CatalogTable = ({
  entries,
  release,
}: {
  entries: HarnessCatalogEntry[];
  release: UseQueryResult<ReleaseManifest>;
}) => (
  <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Harness</TableHead>
          <TableHead>Version</TableHead>
          <TableHead>Credentials</TableHead>
          <TableHead>Current release</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={`${entry.harness}-${entry.harnessVersion}`}>
            <TableCell data-mobile="primary" className="font-medium">
              {HARNESS_LABELS[entry.harness]}
            </TableCell>
            <TableCell data-mobile="summary" className="font-mono text-[13px]">
              {entry.harnessVersion}
            </TableCell>
            <TableCell data-label="Credentials" className="text-xs">
              {entry.credentials.map(({ kind, provider }) => `${provider} ${kind}`).join(", ")}
            </TableCell>
            <TableCell data-label="Current release">
              <ReleaseCell release={release} entry={entry} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

export const HarnessesScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/harnesses" });
  const api = useTenantApi(tenantId);
  const catalog = useHarnessCatalog(tenantId);
  const release = useQuery({ queryKey: keys.release(tenantId), queryFn: () => api.currentRelease() });
  const body = () => {
    if (catalog.isPending) return <TableSkeleton rows={5} />;
    if (catalog.isError) return <ProblemBlock error={catalog.error} onRetry={() => void catalog.refetch()} />;
    return (
      <div className="grid gap-3">
        {release.isError && (
          <ProblemBlock error={release.error} onRetry={() => void release.refetch()} className="text-sm" />
        )}
        <CatalogTable entries={catalog.data} release={release} />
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
        New sessions run the version listed here. A session moves to a new version when its next box starts.
      </p>
      {body()}
    </>
  );
};
