import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { recordedPersonaName } from "../fleet";
import {
  filterEntry,
  formatValue,
  metricMissing,
  modelRows,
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

const EMPTY_TEXT = "No persona has reported work in this period.";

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
        <TableHead key={key} aria-sort={ariaSort(sort, key)}>
          <button type="button" className="font-medium hover:underline" onClick={() => onSort(key)}>
            {key === "name" ? nameLabel : COLUMNS[key].label}
            {sort === key && key !== "name" ? " ↓" : ""}
          </button>
        </TableHead>
      ))}
    </TableRow>
  </TableHeader>
);

const ValueCells = ({ row }: { row: PersonaValues }) =>
  VALUE_COLUMNS.map((key) => (
    <TableCell key={key} data-label={COLUMNS[key].label} className="whitespace-nowrap tabular-nums">
      {row[key] === undefined ? "-" : formatValue(row[key], COLUMNS[key].unit, "Sum")}
    </TableCell>
  ));

const PersonasModelViews = ({ scope }: { scope: CardScope }) => {
  const { view, catalog } = scope;
  const [sort, setSort] = useState<PersonaSort>("hours");
  const [expanded, setExpanded] = useState<string | null>(null);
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
  const toggle = (personaId: string) => setExpanded((current) => (current === personaId ? null : personaId));
  const breakdownRows = sortValueRows(
    modelRows(present.map((query, index) => ({ query, set: breakdownQueries[index]?.data }))),
    sort,
  );
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <ChartCard
        title="Personas"
        queries={queries}
        missing={present.length === 0 ? EMPTY_TEXT : undefined}
        height={160}
        emptyText={EMPTY_TEXT}
      >
        {(sets) => {
          const built = personaRows(present.map((query, index) => ({ query, set: sets[index] })));
          const named = built.map((row) =>
            row.aggregate ? row : { ...row, name: recordedPersonaName(personas.data ?? [], row.personaId) },
          );
          const rows = sortValueRows(named, sort);
          return (
            <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
              <Table aria-label="Personas">
                <SortHeader nameLabel="Persona" sort={sort} onSort={setSort} />
                <TableBody>
                  {rows.map((row) => (
                    <Fragment key={row.personaId}>
                      <TableRow>
                        <TableCell data-mobile="primary" className="whitespace-nowrap">
                          {row.aggregate ? (
                            <span className="font-medium">{row.name}</span>
                          ) : (
                            <span className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-expanded={expanded === row.personaId}
                                aria-label={`${expanded === row.personaId ? "Hide" : "Show"} models for ${row.name}`}
                                onClick={() => toggle(row.personaId)}
                                className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-accent"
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
                      {!row.aggregate &&
                        expanded === row.personaId &&
                        breakdownRows.map((model) => (
                          <TableRow key={model.model} className="bg-muted/50">
                            <TableCell data-mobile="primary" className="whitespace-nowrap pl-8 text-muted-foreground">
                              {model.name}
                            </TableCell>
                            <ValueCells row={model} />
                          </TableRow>
                        ))}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </div>
          );
        }}
      </ChartCard>
      <ChartCard
        title="Models"
        queries={modelQueries}
        missing={present.length === 0 ? EMPTY_TEXT : undefined}
        height={160}
        emptyText={EMPTY_TEXT}
      >
        {(sets) => {
          const rows = sortValueRows(modelRows(present.map((query, index) => ({ query, set: sets[index] }))), sort);
          return (
            <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
              <Table aria-label="Models">
                <SortHeader nameLabel="Model" sort={sort} onSort={setSort} />
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.model}>
                      <TableCell data-mobile="primary" className="whitespace-nowrap font-medium">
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
