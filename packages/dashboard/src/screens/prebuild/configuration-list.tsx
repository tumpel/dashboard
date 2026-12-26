import { Link } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { PlusIcon } from "lucide-react";
import type { ListPage } from "../../api/port";
import { EmptyState } from "../../components/empty-state";
import { ListTable, type MobileCell } from "../../components/list-table";
import { PageHeader } from "../../components/page-header";
import { BranchLink } from "../../components/references";
import { Button } from "../../components/ui/button";
import { formatMinute } from "../../fleet";
import { byAmount, byText, byTime, type ListSearch } from "../../list-search";
import { type PrebuildConfiguration, repositoryName } from "./model";
import { PrebuildStatusBadge } from "./status";

export interface ConfigurationRow {
  tenantId: string;
  configuration: PrebuildConfiguration;
  newestBuildAt: string | null;
}

const column = createColumnHelper<ConfigurationRow>();

export const CONFIGURATION_SORTS = {
  repository: byText("Repository", "Repository"),
  status: byText("Status", "Status"),
  branch: byText("Branch", "Branch"),
  newest: byTime("NewestPrebuild", "Newest prebuild"),
  builds: {
    ...byAmount("AutomaticBuilds", "Builds on merge"),
    labels: { ascending: "Builds on merge, off first", descending: "Builds on merge, on first" },
  },
  updated: byTime("Updated", "Updated"),
};

const MOBILE_CELL: MobileCell = {
  repository: "primary",
  status: "summary",
};

const COLUMNS = [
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
        <span className="whitespace-nowrap">{formatMinute(Date.parse(row.original.newestBuildAt))}</span>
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
    cell: ({ row }) => <span className="whitespace-nowrap">{formatMinute(row.original.configuration.updatedAt)}</span>,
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
  list,
  page,
  isEmpty,
  refreshing,
  isOwner,
}: {
  tenantId: string;
  list: ListSearch;
  page: ListPage<ConfigurationRow> | undefined;
  isEmpty: boolean;
  refreshing: boolean;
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
    {isEmpty ? (
      <EmptyState
        title="No prebuilds yet"
        detail="Onboard a repository and its sessions start with their dependencies already installed."
        action={<OnboardButton tenantId={tenantId} isOwner={isOwner} />}
      />
    ) : (
      <ListTable
        list={list}
        page={page}
        refreshing={refreshing}
        columns={COLUMNS}
        keyOf={(row) => row.configuration.prebuildConfigurationId}
        mobileCell={MOBILE_CELL}
        noun="repository"
        plural="repositories"
        hint="Search repository"
      />
    )}
  </>
);
