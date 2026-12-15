import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { recordedPersonaName } from "../fleet";
import {
  formatValue,
  metricMissing,
  PERSONA_QUERIES,
  PERSONA_SORTS,
  type PersonaSort,
  personaRows,
  seriesQuery,
  sortPersonaRows,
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

const PersonasTable = ({ scope }: { scope: CardScope }) => {
  const { view, catalog } = scope;
  const [sort, setSort] = useState<PersonaSort>("hours");
  const personas = usePersonas(view.tenantId);
  const present = PERSONA_QUERIES.filter(({ metric }) => !metricMissing(catalog.metrics, metric));
  const queries = useMetricSeriesList(
    view.tenantId,
    present.map(({ metric, filter, groupBy }) => ({
      metric,
      query: seriesQuery(view.window, view.bucket, [...scope.filter, ...filter], groupBy),
    })),
  );
  return (
    <ChartCard
      title="Personas"
      queries={queries}
      missing={present.length === 0 ? "No persona has reported work in this period." : undefined}
      height={160}
      emptyText="No persona has reported work in this period."
    >
      {(sets) => {
        const built = personaRows(present.map((query, index) => ({ query, set: sets[index] })));
        const named = built.map((row) =>
          row.aggregate ? row : { ...row, name: recordedPersonaName(personas.data ?? [], row.personaId) },
        );
        const rows = sortPersonaRows(named, sort);
        return (
          <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  {PERSONA_SORTS.map((key) => (
                    <TableHead key={key} aria-sort={ariaSort(sort, key)}>
                      <button type="button" className="font-medium hover:underline" onClick={() => setSort(key)}>
                        {COLUMNS[key].label}
                        {sort === key && key !== "name" ? " ↓" : ""}
                      </button>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.personaId}>
                    <TableCell data-mobile="primary" className="whitespace-nowrap">
                      {row.aggregate ? (
                        <span className="font-medium">{row.name}</span>
                      ) : (
                        <Link
                          to="/t/$tenantId/sessions"
                          params={{ tenantId: view.tenantId }}
                          search={{ state: [], hostId: [], tag: [], trigger: [], personaId: [row.personaId], q: [] }}
                          className="font-medium underline underline-offset-2 hover:no-underline"
                        >
                          {row.name}
                        </Link>
                      )}
                    </TableCell>
                    {VALUE_COLUMNS.map((key) => (
                      <TableCell key={key} data-label={COLUMNS[key].label} className="whitespace-nowrap tabular-nums">
                        {row[key] === undefined ? "-" : formatValue(row[key], COLUMNS[key].unit, "Sum")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        );
      }}
    </ChartCard>
  );
};

export const MetricsPersonasScreen = ({ tenantId, search }: { tenantId: string; search: MetricsSearch }) => (
  <MetricsPage tenantId={tenantId} search={search} title="Personas" path="/personas" filter={[]}>
    {(scope) => <PersonasTable scope={scope} />}
  </MetricsPage>
);
