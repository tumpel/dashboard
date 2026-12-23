import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, useState } from "react";
import type { MetricSeriesSet, PersonaSummary } from "../api/port";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatMib, recordedPersonaName, repositoryLabel } from "../fleet";
import { cn } from "../lib";
import { filterEntry, formatValue, metricMissing } from "../metrics";
import type { MetricsSearch } from "../metrics-search";
import { useMetricCatalog, usePersonas } from "../queries";
import { BucketPanel } from "../screens/metrics-bucket-panel";
import { type CardScope, ChartCard, useOpenPanel, useSeries } from "../screens/metrics-cards";
import {
  Breadcrumb,
  linkSearch,
  METRICS_VIEWS,
  type MetricsView,
  RangeControl,
  useMetricsView,
  ViewProvider,
} from "../screens/metrics-view";
import { DEFAULT_BOX_MIB } from "./box-memory-fixtures";
import { type Level, LevelLabel, levelOf, MemoryBar } from "./box-memory-parts";

const METRIC = "turn.memory.used";
const TURN_LIST = { title: "Memory used", order: "Heaviest turn first", panel: ["details" as const] };
const NOT_MEASURED = "No turn has reported its memory in this period.";

type Dimension = "personaId" | "repository";
const OTHER: Record<Dimension, Dimension> = { personaId: "repository", repository: "personaId" };
const LABELS: Record<Dimension, string> = { personaId: "Persona", repository: "Repository" };

interface UseRow {
  key: string;
  turns: number;
  nineInTenMib: number;
  heaviestMib: number;
  heaviestAt: string;
}

const rowsOf = (set: MetricSeriesSet, dimension: Dimension): UseRow[] =>
  set.series
    .flatMap(({ group, points }) => {
      const heaviest = points.toSorted((left, right) => right.max - left.max)[0];
      if (heaviest === undefined) return [];
      return [
        {
          key: group[dimension] ?? "",
          turns: points.reduce((total, point) => total + point.count, 0),
          nineInTenMib: Math.round(Math.max(...points.map((point) => point.p90))),
          heaviestMib: Math.round(heaviest.max),
          heaviestAt: heaviest.bucketStart,
        },
      ];
    })
    .sort((left, right) => right.heaviestMib - left.heaviestMib);

const personaLevel = (usedMib: number, reservedMib: number): Level => {
  if (usedMib > reservedMib) return "MoreThanReserved";
  const level = levelOf(usedMib, reservedMib);
  return level === "Full" ? "AtTheLimit" : level;
};

const reservedBy = (persona: PersonaSummary | undefined): number => persona?.boxMemoryMib ?? DEFAULT_BOX_MIB;

const groupFor = (
  personas: readonly PersonaSummary[] | undefined,
  dimension: Dimension,
  value: string,
): Record<string, string> =>
  dimension === "repository" ? { repository: value } : { personaName: recordedPersonaName(personas ?? [], value) };

const RowName = ({ scope, dimension, value }: { scope: CardScope; dimension: Dimension; value: string }) => {
  const { tenantId } = scope.view;
  const personas = usePersonas(tenantId);
  if (dimension === "repository") return <span>{repositoryLabel(value)}</span>;
  return (
    <Link
      to="/t/$tenantId/sessions"
      params={{ tenantId }}
      search={{ state: [], hostId: [], trigger: [], personaId: [value], q: [] }}
      className="underline underline-offset-2 hover:no-underline"
    >
      {recordedPersonaName(personas.data ?? [], value)}
    </Link>
  );
};

const UseCells = ({
  scope,
  row,
  group,
  reservedMib,
}: {
  scope: CardScope;
  row: UseRow;
  group: Record<string, string>;
  reservedMib: number | undefined;
}) => {
  const openPanel = useOpenPanel(scope.view);
  const level = reservedMib === undefined ? "Fine" : personaLevel(row.heaviestMib, reservedMib);
  return (
    <>
      <TableCell data-label="Turns measured" className="tabular-nums sm:text-right">
        {formatValue(row.turns, "{turn}", "Count")}
      </TableCell>
      <TableCell data-label="9 in 10 turns stay under" className="tabular-nums sm:text-right">
        {formatMib(row.nineInTenMib)}
      </TableCell>
      <TableCell data-label="Heaviest turn" className="tabular-nums sm:text-right">
        <span className="grid justify-items-end gap-1">
          <button
            type="button"
            className="text-right text-primary hover:underline"
            onClick={() => openPanel(METRIC, Date.parse(row.heaviestAt), group)}
          >
            {formatMib(row.heaviestMib)}
          </button>
          {reservedMib !== undefined && (
            <MemoryBar usedMib={row.heaviestMib} reservedMib={reservedMib} level={level} className="w-28" />
          )}
          <LevelLabel level={level} />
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
  scope: CardScope;
  dimension: Dimension;
  value: string;
  columns: number;
}) => {
  const inner = OTHER[dimension];
  const personas = usePersonas(scope.view.tenantId);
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
  return rowsOf(query.data, inner).map((row) => (
    <TableRow key={row.key} className="bg-muted/50">
      <TableCell data-mobile="primary" className="wrap-anywhere text-muted-foreground sm:pl-10">
        <RowName scope={scope} dimension={inner} value={row.key} />
      </TableCell>
      <UseCells
        scope={scope}
        row={row}
        group={{ ...groupFor(personas.data, dimension, value), ...groupFor(personas.data, inner, row.key) }}
        reservedMib={undefined}
      />
      {columns > 4 && <TableCell />}
    </TableRow>
  ));
};

const UseCard = ({ scope, title, dimension }: { scope: CardScope; title: string; dimension: Dimension }) => {
  const [opened, setOpened] = useState<string | null>(null);
  const query = useSeries(scope, METRIC, [dimension], []);
  const personas = usePersonas(scope.view.tenantId);
  const byPersona = dimension === "personaId";
  const columns = byPersona ? 5 : 4;
  const nameOf = (value: string): string =>
    byPersona ? recordedPersonaName(personas.data ?? [], value) : repositoryLabel(value);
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
                {rowsOf(set, dimension).map((row) => {
                  const open = opened === row.key;
                  const reservedMib = byPersona
                    ? reservedBy(personas.data?.find(({ personaId }) => personaId === row.key))
                    : undefined;
                  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
                  return (
                    <Fragment key={row.key}>
                      <TableRow>
                        <TableCell data-mobile="primary" className="font-medium wrap-anywhere">
                          <span className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-label={`${open ? "Hide" : "Show"} the ${byPersona ? "repositories" : "personas"} of ${nameOf(row.key)}`}
                              onClick={() => setOpened(open ? null : row.key)}
                              className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent"
                            >
                              <Chevron className="size-4" aria-hidden />
                            </button>
                            <RowName scope={scope} dimension={dimension} value={row.key} />
                          </span>
                        </TableCell>
                        <UseCells
                          scope={scope}
                          row={row}
                          group={groupFor(personas.data, dimension, row.key)}
                          reservedMib={reservedMib}
                        />
                        {reservedMib !== undefined && (
                          <TableCell data-label="Persona reserves" className="tabular-nums sm:text-right">
                            {formatMib(reservedMib)}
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

const MemoryNav = ({ view }: { view: MetricsView }) => (
  <nav aria-label="Metrics views" className="mb-4 flex flex-wrap gap-1 border-b pb-2">
    {METRICS_VIEWS.map((item) => (
      <Fragment key={item.to}>
        <Link
          to={item.to}
          params={{ tenantId: view.tenantId }}
          search={linkSearch(view.search, {})}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground"
        >
          {item.label}
        </Link>
        {item.path === "/personas" && (
          <span
            aria-current="page"
            className={cn(
              "rounded-md bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-xs",
              "max-sm:inline-flex max-sm:min-h-11 max-sm:items-center",
            )}
          >
            Memory
          </span>
        )}
      </Fragment>
    ))}
  </nav>
);

export const MemoryMetricsScreen = ({ tenantId, search }: { tenantId: string; search: MetricsSearch }) => {
  const range: MetricsSearch["range"] = search.range.length === 0 ? ["7d"] : search.range;
  const view: MetricsView = { ...useMetricsView(tenantId, { ...search, range }), search, bucket: "Day" };
  const catalog = useMetricCatalog(tenantId, view.window);
  const scope: CardScope | undefined = catalog.data && {
    view,
    catalog: catalog.data,
    filter: [],
    hostNames: (hostId) => hostId,
  };
  return (
    <ViewProvider value={view}>
      <PageHeader title="Memory" crumb={<Breadcrumb view={view} path="" trail="Memory" />} />
      <MemoryNav view={view} />
      <div className="mb-4 grid justify-items-start gap-3">
        <RangeControl view={view} />
        <p className="max-w-[70ch] text-sm text-muted-foreground">
          The most memory a box used during one turn. Give a box more than its heaviest turn: the number leaves out
          cached files, and a box that ran out only shows its own size. A session can have its own memory, so open the
          turn to see the size of its box.
        </p>
      </div>
      {catalog.isError && <ProblemBlock error={catalog.error} onRetry={() => void catalog.refetch()} />}
      {scope === undefined ? (
        <Skeleton aria-busy className="h-64 w-full" />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <UseCard scope={scope} title="By persona" dimension="personaId" />
          <UseCard scope={scope} title="By repository" dimension="repository" />
          <BucketPanel scope={scope} turnList={TURN_LIST} />
        </div>
      )}
    </ViewProvider>
  );
};
