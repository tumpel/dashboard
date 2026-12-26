import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Fragment } from "react";
import type { MetricSeriesSet } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { ProblemBlock } from "../components/problem-block";
import { SortHead } from "../components/sort-head";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../components/ui/table";
import { recordedPersonaName } from "../fleet";
import { cn } from "../lib";
import {
  filterEntry,
  formatValue,
  type ModelRow,
  metricMissing,
  modelRows,
  namesMatching,
  PERSONA_QUERIES,
  PERSONA_SORTS,
  type PersonaSort,
  type PersonaValues,
  personaRows,
  seriesQuery,
  sortValueRows,
} from "../metrics";
import type { MetricsSearch } from "../metrics-search";
import { useMetricSeriesList, usePersonas } from "../queries";
import { type CardScope, ChartCard } from "./metrics-cards";
import { MetricsPage } from "./metrics-page";
import { NameSearch, useSetSearch } from "./metrics-view";

const COLUMNS: Record<PersonaSort, { label: string; unit: string }> = {
  name: { label: "Persona", unit: "" },
  merged: { label: "Changes merged", unit: "{change}" },
  codeLines: { label: "Code lines", unit: "{line}" },
  textLines: { label: "Text lines", unit: "{line}" },
  inputTokens: { label: "Input tokens", unit: "{token}" },
  outputTokens: { label: "Output tokens", unit: "{token}" },
  cacheTokens: { label: "Cache tokens", unit: "{token}" },
  hours: { label: "Hours", unit: "h" },
};

const VALUE_COLUMNS = PERSONA_SORTS.filter((key): key is Exclude<PersonaSort, "name"> => key !== "name");

const ariaSort = (sort: PersonaSort, key: PersonaSort): "ascending" | "descending" | "none" => {
  if (sort !== key) return "none";
  return key === "name" ? "ascending" : "descending";
};

const EMPTY_PERSONAS = "No persona has reported work in this period.";
const EMPTY_MODELS = "No model has reported work in this period.";
const EMPTY_BREAKDOWN = "No model breakdown reported in this period.";

const SortHeader = ({
  nameLabel,
  sort,
  onSort,
}: {
  nameLabel: string;
  sort: PersonaSort;
  onSort: (key: PersonaSort) => void;
}) => (
  <TableHeader>
    <TableRow>
      {PERSONA_SORTS.map((key) => (
        <SortHead
          key={key}
          direction={ariaSort(sort, key)}
          onSort={() => onSort(key)}
          className={cn(key !== "name" && "text-right whitespace-normal [&_button]:text-right")}
        >
          {key === "name" ? nameLabel : COLUMNS[key].label}
        </SortHead>
      ))}
    </TableRow>
  </TableHeader>
);

const ValueCells = ({ row }: { row: PersonaValues }) =>
  VALUE_COLUMNS.map((key) => (
    <TableCell key={key} data-label={COLUMNS[key].label} className="whitespace-nowrap tabular-nums sm:text-right">
      {row[key] === undefined ? "-" : formatValue(row[key], COLUMNS[key].unit, "Sum")}
    </TableCell>
  ));

const BreakdownRows = ({
  queries,
  rows,
}: {
  queries: UseQueryResult<MetricSeriesSet>[];
  rows: readonly ModelRow[];
}) => {
  const failed = queries.find((query) => query.isError);
  if (failed !== undefined) {
    return (
      <TableRow className="bg-muted/50">
        <TableCell colSpan={PERSONA_SORTS.length} data-mobile="full" className="whitespace-normal">
          <ProblemBlock
            error={failed.error}
            onRetry={() => {
              for (const query of queries) if (query.isError) void query.refetch();
            }}
          />
        </TableCell>
      </TableRow>
    );
  }
  if (queries.some((query) => query.data === undefined || query.isPlaceholderData)) {
    return (
      <TableRow className="bg-muted/50">
        <TableCell colSpan={PERSONA_SORTS.length} data-mobile="full">
          <Skeleton aria-busy className="h-5 w-full" />
        </TableCell>
      </TableRow>
    );
  }
  if (rows.length === 0) {
    return (
      <TableRow className="bg-muted/50">
        <TableCell
          colSpan={PERSONA_SORTS.length}
          data-mobile="full"
          className="whitespace-normal text-muted-foreground sm:pl-8"
        >
          {EMPTY_BREAKDOWN}
        </TableCell>
      </TableRow>
    );
  }
  return rows.map((model) => (
    <TableRow key={model.model} className="bg-muted/50">
      <TableCell
        data-mobile="primary"
        className="whitespace-normal text-muted-foreground wrap-anywhere sm:whitespace-nowrap sm:pl-8"
      >
        {model.name}
      </TableCell>
      <ValueCells row={model} />
    </TableRow>
  ));
};

const PersonasModelViews = ({ scope }: { scope: CardScope }) => {
  const { view, catalog } = scope;
  const set = useSetSearch();
  const sort: PersonaSort = view.search.sort[0] ?? "hours";
  const expanded = view.search.persona[0] ?? null;
  const personas = usePersonas(view.tenantId);
  const present = PERSONA_QUERIES.filter(({ metric }) => !metricMissing(catalog.metrics, metric));
  const queries = useMetricSeriesList(
    view.tenantId,
    present.map(({ metric, filter, groupBy }) => ({
      metric,
      query: seriesQuery(view.window, view.bucket, [...scope.filter, ...filter], groupBy),
    })),
  );
  const modelQueries = useMetricSeriesList(
    view.tenantId,
    present.map(({ metric, filter }) => ({
      metric,
      query: seriesQuery(view.window, view.bucket, [...scope.filter, ...filter], ["model"]),
    })),
  );
  const breakdownQueries = useMetricSeriesList(
    view.tenantId,
    present.map(({ metric, filter }) => ({
      metric: expanded === null ? null : metric,
      query: seriesQuery(
        view.window,
        view.bucket,
        [...scope.filter, ...(expanded === null ? [] : [filterEntry("personaId", expanded)]), ...filter],
        ["model"],
      ),
    })),
  );
  if (present.length === 0) {
    return (
      <EmptyState
        title="No persona performance in this range"
        detail="Personas report hours, tokens, lines and merged changes while they run turns. Pick a longer range, or start a session."
        action={
          <Button
            variant="outline"
            render={
              <Link
                to="/t/$tenantId/sessions/new"
                params={{ tenantId: view.tenantId }}
                search={{ source: [], persona: [], repo: [], issue: [], model: [], prompt: [] }}
              />
            }
          >
            Start a session
          </Button>
        }
      />
    );
  }
  const onSort = (key: PersonaSort) => set({ sort: [key] });
  const toggle = (personaId: string) => set({ persona: expanded === personaId ? [] : [personaId] });
  const breakdownRows = sortValueRows(
    modelRows(present.map((query, index) => ({ query, set: breakdownQueries[index]?.data }))),
    sort,
  );
  return (
    <div className="grid gap-4">
      {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
      <ChartCard title="Personas" queries={queries} missing={undefined} height={160} emptyText={EMPTY_PERSONAS}>
        {(sets) => {
          const built = personaRows(present.map((query, index) => ({ query, set: sets[index] })));
          const named = built.map((row) =>
            row.aggregate || personas.data === undefined
              ? row
              : { ...row, name: recordedPersonaName(personas.data, row.personaId) },
          );
          const rows = sortValueRows(namesMatching(named, view.search.q[0] ?? ""), sort);
          return (
            <>
              <NameSearch noun="personas" total={named.length} shown={rows.length} />
              {rows.length > 0 && (
                <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
                  <Table aria-label="Personas">
                    <SortHeader nameLabel="Persona" sort={sort} onSort={onSort} />
                    <TableBody>
                      {rows.map((row) => (
                        <Fragment key={row.personaId}>
                          <TableRow>
                            <TableCell
                              data-mobile="primary"
                              className="whitespace-normal wrap-anywhere sm:whitespace-nowrap"
                            >
                              {row.aggregate ? (
                                <span className="font-medium">{row.name}</span>
                              ) : (
                                <span className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-expanded={expanded === row.personaId}
                                    aria-label={`${expanded === row.personaId ? "Hide" : "Show"} models for ${row.name}`}
                                    onClick={() => toggle(row.personaId)}
                                    className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent"
                                  >
                                    {expanded === row.personaId ? (
                                      <ChevronDownIcon className="size-4" aria-hidden />
                                    ) : (
                                      <ChevronRightIcon className="size-4" aria-hidden />
                                    )}
                                  </button>
                                  <Link
                                    to="/t/$tenantId/sessions"
                                    params={{ tenantId: view.tenantId }}
                                    search={{ state: [], hostId: [], trigger: [], personaId: [row.personaId], q: [] }}
                                    className="font-medium underline underline-offset-2 hover:no-underline"
                                  >
                                    {row.name}
                                  </Link>
                                </span>
                              )}
                            </TableCell>
                            <ValueCells row={row} />
                          </TableRow>
                          {!row.aggregate && expanded === row.personaId && (
                            <BreakdownRows queries={breakdownQueries} rows={breakdownRows} />
                          )}
                        </Fragment>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          );
        }}
      </ChartCard>
      <ChartCard title="Models" queries={modelQueries} missing={undefined} height={160} emptyText={EMPTY_MODELS}>
        {(sets) => {
          const rows = sortValueRows(modelRows(present.map((query, index) => ({ query, set: sets[index] }))), sort);
          return (
            <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
              <Table aria-label="Models">
                <SortHeader nameLabel="Model" sort={sort} onSort={onSort} />
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.model}>
                      <TableCell
                        data-mobile="primary"
                        className="whitespace-normal font-medium wrap-anywhere sm:whitespace-nowrap"
                      >
                        {row.name}
                      </TableCell>
                      <ValueCells row={row} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          );
        }}
      </ChartCard>
    </div>
  );
};

export const MetricsPersonasScreen = ({ tenantId, search }: { tenantId: string; search: MetricsSearch }) => (
  <MetricsPage tenantId={tenantId} search={search} title="Personas" path="/personas" filter={[]}>
    {(scope) => <PersonasModelViews scope={scope} />}
  </MetricsPage>
);
