import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { Columns3Icon, ExternalLinkIcon, XIcon } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import type { Prebuild } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { PrebuildStateBadge } from "../components/status-badge";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatTime } from "../fleet";
import { cn } from "../lib";
import {
  finishedAtOf,
  formatBytes,
  PREBUILD_STATES,
  repositoryName,
  sessionIdOfLogUrl,
  shortDigest,
  standingFailure,
} from "../prebuild-rows";
import { NO_WIZARD_SEARCH } from "../prebuild-wizard";
import { useLatestPrebuilds, usePersonas, usePrebuildFailure, usePrebuilds } from "../queries";
import { RebuildPrebuildDialog } from "./rebuild-prebuild";

const ROUTE = "/t/$tenantId/prebuilds";

const shortTime = (iso: string): string => formatTime(Date.parse(iso)).slice(5, 16);

export const LogLink = ({ tenantId, prebuild }: { tenantId: string; prebuild: Prebuild }) => {
  const sessionId = sessionIdOfLogUrl(prebuild.logUrl);
  return (
    <Button asChild variant="outline" size="sm">
      {sessionId === undefined ? (
        <a href={prebuild.logUrl} target="_blank" rel="noreferrer">
          Open log
          <ExternalLinkIcon aria-hidden />
        </a>
      ) : (
        <Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }}>
          Open log
        </Link>
      )}
    </Button>
  );
};

const TableLogLink = ({ prebuild }: { prebuild: Prebuild }) => {
  const { tenantId } = useParams({ from: ROUTE });
  const sessionId = sessionIdOfLogUrl(prebuild.logUrl);
  const className = "inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline";
  if (sessionId !== undefined) {
    return (
      <Link className={className} to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }}>
        Open log
      </Link>
    );
  }
  return (
    <a className={className} href={prebuild.logUrl} target="_blank" rel="noreferrer">
      Log
      <ExternalLinkIcon className="size-3" aria-hidden />
    </a>
  );
};

const RebuildLink = () => (
  <Button asChild size="sm" variant="outline">
    <Link to="." hash="rebuild" search={(search) => search}>
      Rebuild
    </Link>
  </Button>
);

const NewPrebuildLink = ({ tenantId }: { tenantId: string }) => (
  <Button asChild>
    <Link to="/t/$tenantId/prebuilds/new" params={{ tenantId }} search={NO_WIZARD_SEARCH}>
      New prebuild
    </Link>
  </Button>
);

const TemplateStepLink = ({
  tenantId,
  repository,
  personaId,
  label,
}: {
  tenantId: string;
  repository: string;
  personaId: string | null;
  label: string;
}) => (
  <Button asChild size="sm" variant="outline">
    <Link
      to="/t/$tenantId/prebuilds/new/template"
      params={{ tenantId }}
      search={{ ...NO_WIZARD_SEARCH, repo: repositoryName(repository), persona: personaId }}
    >
      {label}
    </Link>
  </Button>
);

const Facts = ({ facts }: { facts: ReadonlyArray<readonly [string, ReactNode]> }) => (
  <dl className="grid gap-1 text-sm sm:grid-cols-[8rem_1fr]">
    {facts.map(([name, value]) => (
      <div key={name} className="contents">
        <dt className="text-muted-foreground">{name}</dt>
        <dd className="min-w-0 break-all">{value}</dd>
      </div>
    ))}
  </dl>
);

const mono = (text: string) => <span className="font-mono text-[13px]">{text}</span>;

const FailurePanel = ({ tenantId, prebuild }: { tenantId: string; prebuild: Prebuild }) => {
  const failure = usePrebuildFailure(tenantId, prebuild.prebuildId);
  if (failure.isPending) return <Skeleton className="h-32 w-full" />;
  if (failure.isError) return <ProblemBlock error={failure.error} onRetry={() => void failure.refetch()} />;
  const finishedAt = finishedAtOf(prebuild);
  return (
    <div className="grid gap-3">
      <ProblemCard
        wording={{
          title: `Prebuild failed in ${failure.data.phase}: ${repositoryName(prebuild.repository)}`,
          detail: failure.data.detail,
          fix: `${failure.data.fix} Boxes start from the image alone until a prebuild of this repository is Done.`,
        }}
        actions={
          <>
            <RebuildLink />
            <LogLink tenantId={tenantId} prebuild={prebuild} />
          </>
        }
      />
      <Facts
        facts={[
          ["Phase", `${failure.data.phase} (of Dispatch, Build, Upload, Conversion)`],
          ["Input digest", mono(shortDigest(prebuild.inputDigest))],
          ["Started", formatTime(Date.parse(prebuild.startedAt))],
          ["Finished", finishedAt === null ? "" : formatTime(Date.parse(finishedAt))],
        ]}
      />
    </div>
  );
};

const LatestPanel = ({
  tenantId,
  prebuild,
  onRefresh,
}: {
  tenantId: string;
  prebuild: Prebuild;
  onRefresh: () => void;
}) => {
  const status = prebuild.status;
  const started = formatTime(Date.parse(prebuild.startedAt));
  if (status.state === "Failed") return null;
  if (status.state === "Done") {
    return (
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold wrap-anywhere">{repositoryName(prebuild.repository)}</h2>
          <PrebuildStateBadge state="Done" />
          <span className="flex-1" />
          <RebuildLink />
          <LogLink tenantId={tenantId} prebuild={prebuild} />
        </div>
        <Facts
          facts={[
            ["Input digest", mono(prebuild.inputDigest)],
            ["Layer", `${formatBytes(status.layerSizeBytes)}, ${shortDigest(status.layerDigest)}`],
            ["Ran", `${started} to ${formatTime(Date.parse(status.finishedAt))}`],
            ["Guest image", mono(shortDigest(prebuild.guestImageDigest))],
            ["Used by", "Sessions on this repository whose inputs match this digest"],
          ]}
        />
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold wrap-anywhere">{repositoryName(prebuild.repository)}</h2>
        <PrebuildStateBadge state={status.state} />
        <span className="flex-1" />
        <Button size="sm" variant="outline" onClick={onRefresh}>
          Refresh
        </Button>
        <LogLink tenantId={tenantId} prebuild={prebuild} />
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {status.state} since {started}. The row re-reads when the control plane reports a change, and on Refresh.
      </p>
      <Facts facts={[["Input digest", mono(prebuild.inputDigest)]]} />
    </div>
  );
};

const DefaultConfigNote = ({ tenantId, prebuild }: { tenantId: string; prebuild: Prebuild }) => (
  <div role="note" className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-3 text-sm">
    <p className="min-w-0 flex-1">
      Built with the default setup. A new build needs a devcontainer.json: pick a template to add one in a pull request.
    </p>
    <TemplateStepLink
      tenantId={tenantId}
      repository={prebuild.repository}
      personaId={prebuild.personaId}
      label="Pick a template"
    />
  </div>
);

const SelectedPanel = ({ tenantId, repository }: { tenantId: string; repository: string }) => {
  const list = usePrebuilds(tenantId, repository);
  const latest = list.data?.[0];
  const failed = standingFailure(list.data ?? []);
  const body = () => {
    if (list.isPending) return <Skeleton className="h-24 w-full" />;
    if (list.isError) return <ProblemBlock error={list.error} onRetry={() => void list.refetch()} />;
    if (latest === undefined) {
      return (
        <div className="grid justify-items-start gap-2">
          <h2 className="font-semibold wrap-anywhere">{repositoryName(repository)}</h2>
          <p className="text-sm text-muted-foreground">
            No prebuild yet. Boxes start from the image alone until a prebuild is Done.
          </p>
          <TemplateStepLink tenantId={tenantId} repository={repository} personaId={null} label="Set up a prebuild" />
        </div>
      );
    }
    return (
      <div className="grid gap-4">
        {latest.configSource === "Default" && <DefaultConfigNote tenantId={tenantId} prebuild={latest} />}
        {failed !== undefined && <FailurePanel tenantId={tenantId} prebuild={failed} />}
        <LatestPanel tenantId={tenantId} prebuild={latest} onRefresh={() => void list.refetch()} />
      </div>
    );
  };
  return (
    <section
      aria-label={`Prebuild of ${repositoryName(repository)}`}
      className={cn("mt-4 rounded-lg border bg-card p-4", failed !== undefined && "border-2 border-destructive")}
    >
      {body()}
    </section>
  );
};

const column = createColumnHelper<Prebuild>();

const MOBILE_CELL: Record<string, "primary" | "summary" | "action" | undefined> = {
  repository: "primary",
  state: "summary",
  log: "action",
};

const columnsFor = (onSelect: (repository: string) => void) => [
  column.display({
    id: "repository",
    header: "Repository",
    enableHiding: false,
    cell: ({ row }) => (
      <button
        type="button"
        className="text-left font-medium wrap-anywhere hover:underline"
        onClick={() => onSelect(row.original.repository)}
      >
        {repositoryName(row.original.repository)}
      </button>
    ),
  }),
  column.display({
    id: "state",
    header: "State",
    cell: ({ row }) => (
      <span className="grid justify-items-start gap-1">
        <PrebuildStateBadge state={row.original.status.state} />
        {row.original.status.state === "Failed" && (
          <span className="text-xs font-semibold text-destructive">Failed in {row.original.status.phase}</span>
        )}
      </span>
    ),
  }),
  column.display({
    id: "inputDigest",
    header: "Input digest",
    cell: ({ row }) => mono(shortDigest(row.original.inputDigest)),
  }),
  column.display({
    id: "started",
    header: "Started",
    cell: ({ row }) => <span className="whitespace-nowrap">{shortTime(row.original.startedAt)}</span>,
  }),
  column.display({
    id: "finished",
    header: "Finished",
    cell: ({ row }) => {
      const finishedAt = finishedAtOf(row.original);
      return <span className="whitespace-nowrap">{finishedAt === null ? "" : shortTime(finishedAt)}</span>;
    },
  }),
  column.display({
    id: "layer",
    header: "Layer",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        {row.original.status.state === "Done" ? formatBytes(row.original.status.layerSizeBytes) : ""}
      </span>
    ),
  }),
  column.display({
    id: "log",
    header: "Log",
    cell: ({ row }) => <TableLogLink prebuild={row.original} />,
  }),
];

const PrebuildTable = ({
  prebuilds,
  selected,
  onSelect,
}: {
  prebuilds: Prebuild[];
  selected: string | null;
  onSelect: (repository: string) => void;
}) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo(() => columnsFor(onSelect), [onSelect]);
  const table = useReactTable({
    data: prebuilds,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {prebuilds.length} {prebuilds.length === 1 ? "repository" : "repositories"}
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
            <TableRow
              key={row.original.repository}
              aria-selected={selected === row.original.repository}
              className={cn(
                selected === row.original.repository && "bg-accent",
                row.original.status.state === "Failed" && "border-l-4 border-l-destructive",
              )}
            >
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

export const PrebuildsScreen = () => {
  const { tenantId } = useParams({ from: ROUTE });
  const search = useSearch({ from: ROUTE });
  const navigate = useNavigate({ from: ROUTE });
  const latest = useLatestPrebuilds(tenantId);
  const personas = usePersonas(tenantId);
  const selected = search.repo;
  const prebuilds = latest.data ?? [];

  const toggleState = (state: (typeof search.state)[number]) =>
    void navigate({
      search: (prev) => ({
        ...prev,
        state: prev.state.includes(state) ? prev.state.filter((item) => item !== state) : [...prev.state, state],
      }),
    });
  const select = (repository: string) => void navigate({ search: (prev) => ({ ...prev, repo: repository }) });

  const visible = prebuilds.filter(
    (prebuild) => search.state.length === 0 || search.state.some((state) => state === prebuild.status.state),
  );

  const body = () => {
    if (latest.isPending) return <TableSkeleton rows={4} />;
    if (latest.isError) return <ProblemBlock error={latest.error} onRetry={() => void latest.refetch()} />;
    if (prebuilds.length === 0) {
      return (
        <EmptyState
          title="No prebuild yet"
          detail="A repository shows here once its first prebuild starts. New prebuild picks a repository and a template, and opens a pull request that adds its devcontainer.json."
          action={<NewPrebuildLink tenantId={tenantId} />}
        />
      );
    }
    if (visible.length === 0) {
      return (
        <div className="grid justify-items-start gap-2 rounded-lg border bg-card p-6">
          <p className="font-medium">No repository's latest prebuild matches this filter</p>
        </div>
      );
    }
    return (
      <>
        <PrebuildTable prebuilds={visible} selected={selected} onSelect={select} />
        {selected !== null && <SelectedPanel tenantId={tenantId} repository={selected} />}
      </>
    );
  };

  return (
    <>
      <PageHeader title="Prebuilds" actions={<NewPrebuildLink tenantId={tenantId} />} />
      <fieldset className="mb-3 flex flex-wrap items-center gap-2">
        <legend className="sr-only">Filter by state</legend>
        {PREBUILD_STATES.map((state) => {
          const on = search.state.includes(state);
          return (
            <button
              key={state}
              type="button"
              aria-pressed={on}
              onClick={() => toggleState(state)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-3 py-1 text-sm",
                on ? "tint border-transparent [--c:var(--fabric-accent)]" : "border-border bg-card hover:bg-muted",
              )}
            >
              {state}
              {on && <XIcon className="size-3" aria-hidden />}
            </button>
          );
        })}
        {search.state.length > 0 && (
          <Button
            variant="link"
            size="sm"
            className="h-auto px-1"
            onClick={() => void navigate({ search: (prev) => ({ ...prev, state: [] }) })}
          >
            Clear filters
          </Button>
        )}
      </fieldset>
      {body()}
      {selected !== null && prebuilds.length > 0 && (
        <RebuildPrebuildDialog
          tenantId={tenantId}
          repository={selected}
          latest={prebuilds.find((prebuild) => prebuild.repository === selected) ?? null}
          personas={personas}
        />
      )}
    </>
  );
};
