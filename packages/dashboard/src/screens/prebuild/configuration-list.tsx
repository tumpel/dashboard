import { Link } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { PlusIcon } from "lucide-react";
import { EmptyState } from "../../components/empty-state";
import { PageHeader } from "../../components/page-header";
import { BranchLink } from "../../components/references";
import { ResourceTable } from "../../components/resource-table";
import { TableSkeleton } from "../../components/table-skeleton";
import { Button } from "../../components/ui/button";
import { formatTime } from "../../fleet";
import { type PrebuildConfiguration, repositoryName } from "./model";
import { PrebuildStatusBadge } from "./status";

export interface ConfigurationRow {
  tenantId: string;
  configuration: PrebuildConfiguration;
  newestBuildAt: string | null;
}

const column = createColumnHelper<ConfigurationRow>();

export const MOBILE_CELL: Record<string, "primary" | "summary" | undefined> = {
  repository: "primary",
  status: "summary",
};

export const COLUMNS = [
  column.display({
    id: "repository",
    header: "Repository",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/prebuilds/$prebuildConfigurationId"
        params={{
          tenantId: row.original.tenantId,
          prebuildConfigurationId: row.original.configuration.prebuildConfigurationId,
        }}
        className="font-medium whitespace-normal wrap-anywhere hover:underline"
      >
        {repositoryName(row.original.configuration.repository)}
      </Link>
    ),
  }),
  column.display({
    id: "status",
    header: "Status",
    cell: ({ row }) => <PrebuildStatusBadge state={row.original.configuration.status.state} />,
  }),
  column.display({
    id: "branch",
    header: "Branch",
    cell: ({ row: { original } }) => (
      <span className="font-mono text-[13px]">
        <BranchLink repository={original.configuration.repository} branch={original.configuration.branch} />
      </span>
    ),
  }),
  column.display({
    id: "newest",
    header: "Newest prebuild",
    cell: ({ row }) =>
      row.original.newestBuildAt === null ? (
        <span className="text-muted-foreground">none yet</span>
      ) : (
        <span className="whitespace-nowrap">{formatTime(Date.parse(row.original.newestBuildAt)).slice(0, 16)}</span>
      ),
  }),
  column.display({
    id: "builds",
    header: "Builds on merge",
    cell: ({ row }) => (row.original.configuration.automaticBuilds ? "On" : "Off"),
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatTime(row.original.configuration.updatedAt).slice(0, 16)}</span>
    ),
  }),
];

const OnboardButton = ({ tenantId, isOwner }: { tenantId: string; isOwner: boolean }) =>
  isOwner ? (
    <Button render={<Link to="/t/$tenantId/prebuilds/new" params={{ tenantId }} />}>
      <PlusIcon aria-hidden /> Onboard a repository
    </Button>
  ) : (
    <Button disabled aria-describedby="prebuild-owner-only">
      <PlusIcon aria-hidden /> Onboard a repository
    </Button>
  );

export const ConfigurationList = ({
  tenantId,
  rows,
  isOwner,
}: {
  tenantId: string;
  rows: ConfigurationRow[] | null;
  isOwner: boolean;
}) => (
  <>
    <PageHeader
      title="Prebuilds"
      detail={
        <p className="text-sm text-muted-foreground">
          A prebuild holds a repository's installed dependencies, so a session starts without installing them.
        </p>
      }
      actions={<OnboardButton tenantId={tenantId} isOwner={isOwner} />}
    />
    {!isOwner && (
      <p id="prebuild-owner-only" className="mb-3 text-sm text-muted-foreground">
        Only an Owner onboards a repository.
      </p>
    )}
    {rows === null && <TableSkeleton rows={4} />}
    {rows !== null && rows.length === 0 && (
      <EmptyState
        title="No prebuilds yet"
        detail="Onboard a repository and its sessions start with their dependencies already installed."
        action={<OnboardButton tenantId={tenantId} isOwner={isOwner} />}
      />
    )}
    {rows !== null && rows.length > 0 && (
      <ResourceTable
        rows={rows}
        columns={COLUMNS}
        keyOf={(row) => row.configuration.prebuildConfigurationId}
        mobileCell={MOBILE_CELL}
        noun="configuration"
      />
    )}
  </>
);
