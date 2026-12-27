import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, useState } from "react";
import type { MetricCatalog, PersonaSummary, PrebuildConfiguration } from "../api/port";
import { DEFAULT_BOX_MIB, personaLevel } from "../box-memory";
import { MemoryBar, MemoryLevelLabel } from "../components/box-memory";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatMib, repositoryLabel } from "../fleet";
import { filterEntry, formatValue, metricMissing, type PeakRow, peakRows } from "../metrics";
import type { MetricsSearch } from "../metrics-search";
import { usePrebuildConfigurations } from "../prebuild-queries";
import { useMetricCatalog, usePersonas } from "../queries";
import { BucketPanel } from "./metrics-bucket-panel";
import { type CardScope, ChartCard, useOpenPanel, useSeries } from "./metrics-cards";
import { Breadcrumb, MetricsNav, type MetricsView, RangeControl, useMetricsView, ViewProvider } from "./metrics-view";

const METRIC = "turn.memory.used";
const NOT_MEASURED = "No turn has reported its memory in this period.";

type Dimension = "personaId" | "repository";
const OTHER: Record<Dimension, Dimension> = { personaId: "repository", repository: "personaId" };
const LABELS: Record<Dimension, string> = { personaId: "Persona", repository: "Repository" };

interface MemoryScope extends CardScope {
  nameOf: (dimension: string, value: string) => string;
  reservedBy: (personaId: string) => number | undefined;
}

const scopeOf = (
  view: MetricsView,
  catalog: MetricCatalog,
  personas: readonly PersonaSummary[],
  prebuilds: readonly PrebuildConfiguration[],
): MemoryScope => {
  const personaOf = (personaId: string) => personas.find((persona) => persona.personaId === personaId);
  return {
    view,
    catalog,
    filter: [],
    hostNames: (hostId) => hostId,
    nameOf: (dimension, value) => {
      if (dimension === "repository") return repositoryLabel(value);
      const persona = personaOf(value);
      if (persona !== undefined) return persona.name;
      const prebuild = prebuilds.find(({ prebuildConfigurationId }) => prebuildConfigurationId === value);
      return prebuild === undefined
        ? "Deleted persona or prebuild"
        : `Prebuild of ${repositoryLabel(prebuild.repository)}`;
    },
    reservedBy: (personaId) => {
      const persona = personaOf(personaId);
      return persona && (persona.boxMemoryMib ?? DEFAULT_BOX_MIB);
    },
  };
};

const RowName = ({ scope, dimension, value }: { scope: MemoryScope; dimension: Dimension; value: string }) => {
  const name = scope.nameOf(dimension, value);
  if (dimension === "repository") return <span>{name}</span>;
  return (
    <Link
      to="/t/$tenantId/sessions"
      params={{ tenantId: scope.view.tenantId }}
      search={{ personaId: [value] }}
      className="underline underline-offset-2 hover:no-underline"
    >
      {name}
    </Link>
  );
};

const PeakCells = ({
  scope,
  row,
  group,
  reservedMib,
}: {
  scope: MemoryScope;
  row: PeakRow;
  group: Record<string, string>;
  reservedMib: number | undefined;
}) => {
  const openPanel = useOpenPanel(scope.view);
  const level = reservedMib === undefined ? "Fine" : personaLevel(row.heaviest, reservedMib);
  return (
    <>
      <TableCell data-label="Turns measured" className="tabular-nums sm:text-right">
        {formatValue(row.turns, "{turn}", "Count")}
      </TableCell>
      <TableCell data-label="9 in 10 turns stay under" className="tabular-nums sm:text-right">
        {formatMib(row.nineInTen)}
      </TableCell>
      <TableCell data-label="Heaviest turn" className="tabular-nums sm:text-right">
        <span className="grid justify-items-end gap-1">
          <button
            type="button"
            className="text-right text-primary hover:underline"
            onClick={() => openPanel(METRIC, Date.parse(row.heaviestAt), group)}
          >
            {formatMib(row.heaviest)}
          </button>
          {reservedMib !== undefined && (
            <MemoryBar usedMib={row.heaviest} reservedMib={reservedMib} level={level} className="w-28" />
          )}
          <MemoryLevelLabel level={level} />
        </span>
      </TableCell>
    </>
  );
};

const Breakdown = ({
  scope,
  dimension,
  value,
  columns,
}: {
  scope: MemoryScope;
  dimension: Dimension;
  value: string;
  columns: number;
}) => {
  const inner = OTHER[dimension];
  const query = useSeries(scope, METRIC, [inner], [filterEntry(dimension, value)]);
  if (query.data === undefined)
    return (
      <TableRow className="bg-muted/50">
        <TableCell colSpan={columns} data-mobile="full">
          {query.isError ? (
            <ProblemBlock error={query.error} onRetry={() => void query.refetch()} />
          ) : (
            <Skeleton aria-busy className="h-5 w-full" />
          )}
        </TableCell>
      </TableRow>
    );
  return peakRows(query.data, inner).map((row) => (
    <TableRow key={row.key} className="bg-muted/50">
      <TableCell data-mobile="primary" className="whitespace-normal wrap-anywhere text-muted-foreground sm:pl-10">
        <RowName scope={scope} dimension={inner} value={row.key} />
      </TableCell>
      <PeakCells scope={scope} row={row} group={{ [dimension]: value, [inner]: row.key }} reservedMib={undefined} />
      {dimension === "personaId" && <TableCell />}
    </TableRow>
  ));
};

const PeakCard = ({ scope, title, dimension }: { scope: MemoryScope; title: string; dimension: Dimension }) => {
  const [opened, setOpened] = useState<string | null>(null);
  const query = useSeries(scope, METRIC, [dimension], []);
  const byPersona = dimension === "personaId";
  const columns = byPersona ? 5 : 4;
  return (
    <ChartCard
      title={title}
      queries={[query]}
      missing={metricMissing(scope.catalog.metrics, METRIC) ? NOT_MEASURED : undefined}
      height={160}
      emptyText={NOT_MEASURED}
    >
      {([set]) =>
        set === undefined ? null : (
          <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
            <Table aria-label={title}>
              <TableHeader>
                <TableRow>
                  <TableHead>{LABELS[dimension]}</TableHead>
                  <TableHead className="text-right">Turns measured</TableHead>
                  <TableHead className="text-right">9 in 10 turns stay under</TableHead>
                  <TableHead className="text-right">Heaviest turn</TableHead>
                  {byPersona && <TableHead className="text-right">Persona reserves</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {peakRows(set, dimension).map((row) => {
                  const open = opened === row.key;
                  const reservedMib = byPersona ? scope.reservedBy(row.key) : undefined;
                  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
                  return (
                    <Fragment key={row.key}>
                      <TableRow>
                        <TableCell data-mobile="primary" className="font-medium whitespace-normal wrap-anywhere">
                          <span className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-label={`${open ? "Hide" : "Show"} the ${byPersona ? "repositories" : "personas"} of ${scope.nameOf(dimension, row.key)}`}
                              onClick={() => setOpened(open ? null : row.key)}
                              className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent"
                            >
                              <Chevron className="size-4" aria-hidden />
                            </button>
                            <RowName scope={scope} dimension={dimension} value={row.key} />
                          </span>
                        </TableCell>
                        <PeakCells scope={scope} row={row} group={{ [dimension]: row.key }} reservedMib={reservedMib} />
                        {byPersona && (
                          <TableCell data-label="Persona reserves" className="tabular-nums sm:text-right">
                            {reservedMib === undefined ? "-" : formatMib(reservedMib)}
                          </TableCell>
                        )}
                      </TableRow>
                      {open && <Breakdown scope={scope} dimension={dimension} value={row.key} columns={columns} />}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )
      }
    </ChartCard>
  );
};

const MemoryViews = ({ view }: { view: MetricsView }) => {
  const catalog = useMetricCatalog(view.tenantId, view.window);
  const personas = usePersonas(view.tenantId);
  const prebuilds = usePrebuildConfigurations(view.tenantId);
  const failed = [catalog, personas, prebuilds].find((read) => read.isError);
  if (failed !== undefined) return <ProblemBlock error={failed.error} onRetry={() => void failed.refetch()} />;
  if (catalog.data === undefined || personas.data === undefined || prebuilds.data === undefined)
    return <Skeleton aria-busy className="h-64 w-full" />;
  const scope = scopeOf(view, catalog.data, personas.data, prebuilds.data);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <PeakCard scope={scope} title="By persona" dimension="personaId" />
      <PeakCard scope={scope} title="By repository" dimension="repository" />
      <BucketPanel
        scope={scope}
        turnList={{
          title: "Memory used",
          note: "Heaviest turn first",
          order: "ValueDescending",
          nameOf: scope.nameOf,
        }}
      />
    </div>
  );
};

export const MetricsMemoryScreen = ({ tenantId, search }: { tenantId: string; search: MetricsSearch }) => {
  const range: MetricsSearch["range"] = search.range.length === 0 ? ["7d"] : search.range;
  const view: MetricsView = { ...useMetricsView(tenantId, { ...search, range }), search, bucket: "Day" };
  return (
    <ViewProvider value={view}>
      <PageHeader title="Memory" crumb={<Breadcrumb view={view} path="" trail="Memory" />} />
      <MetricsNav view={view} path="/memory" />
      <div className="mb-4 grid justify-items-start gap-3">
        <RangeControl view={view} />
        <p className="max-w-[70ch] text-sm text-muted-foreground">
          The most memory a box used during one turn. Give a box more than its heaviest turn: the number leaves out
          cached files, and a box that ran out only shows its own size. A session can have its own memory, so open the
          turn to see the size of its box.
        </p>
      </div>
      <MemoryViews view={view} />
    </ViewProvider>
  );
};
