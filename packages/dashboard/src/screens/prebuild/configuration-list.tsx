import { createColumnHelper } from "@tanstack/react-table";
import { PlusIcon } from "lucide-react";
import { EmptyState } from "../../components/empty-state";
import { PageHeader } from "../../components/page-header";
import { ResourceTable } from "../../components/resource-table";
import { TableSkeleton } from "../../components/table-skeleton";
import { Button } from "../../components/ui/button";
import { formatTime } from "../../fleet";
import { type PrebuildConfiguration, repositoryName } from "./model";
import { PrebuildStatusBadge } from "./status";

export interface ConfigurationRow {
  configuration: PrebuildConfiguration;
  newestBuildAt: string | null;
}

const column = createColumnHelper<ConfigurationRow>();

const MOBILE_CELL: Record<string, "primary" | "summary" | undefined> = {
  repository: "primary",
  status: "summary",
};

const COLUMNS = [
  column.display({
    id: "repository",
    header: "Repository",
    enableHiding: false,
    cell: ({ row }) => (
      <a href="#configuration" className="font-medium wrap-anywhere hover:underline">
        {repositoryName(row.original.configuration.repository)}
      </a>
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
    cell: ({ row }) => <span className="font-mono text-[13px] wrap-anywhere">{row.original.configuration.branch}</span>,
  }),
  column.display({
    id: "newest",
    header: "Newest prebuild",
    cell: ({ row }) =>
      row.original.newestBuildAt === null ? (
        <span className="text-muted-foreground">none yet</span>
      ) : (
        <span className="whitespace-nowrap">{formatTime(Date.parse(row.original.newestBuildAt))}</span>
      ),
  }),
  column.display({
    id: "builds",
    header: "Builds on merge",
    cell: ({ row }) => (row.original.configuration.automaticBuilds ? "On" : "Off"),
  }),
];

const OnboardButton = ({ isOwner }: { isOwner: boolean }) => (
  <Button disabled={!isOwner} aria-describedby={isOwner ? undefined : "prebuild-owner-only"}>
    <PlusIcon aria-hidden /> Onboard a repository
  </Button>
);

export const ConfigurationList = ({ rows, isOwner }: { rows: ConfigurationRow[] | null; isOwner: boolean }) => (
  <>
    <PageHeader
      title="Prebuilds"
      detail={
        <p className="text-sm text-muted-foreground">
          A prebuild holds a repository's installed dependencies, so a session starts without installing them.
        </p>
      }
      actions={<OnboardButton isOwner={isOwner} />}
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
        action={<OnboardButton isOwner={isOwner} />}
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
