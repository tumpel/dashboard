import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, SearchIcon } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { ColumnsMenu } from "../../components/columns-menu";
import { TableSkeleton } from "../../components/table-skeleton";
import { Button } from "../../components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "../../components/ui/empty";
import { Input } from "../../components/ui/input";
import { NativeSelect } from "../../components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { cn } from "../../lib";

const SEARCH_DELAY_MS = 250;
const SEARCH_LIMIT = 200;
const SEARCH_FROM_ITEMS = 10;

const texts = z.array(z.string()).catch([]).default([]);

export const ListSearchSchema = z.object({ q: texts, order: texts, after: texts, state: texts });

type ListSearch = z.infer<typeof ListSearchSchema>;

export interface ListQuery {
  search: string;
  order: string | undefined;
  after: string | undefined;
  state: string | undefined;
}

export interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ColumnSort {
  ascending: string;
  descending: string;
  first: "ascending" | "descending";
  labels: { ascending: string; descending: string };
}

export const byText = (order: string, label: string): ColumnSort => ({
  ascending: `${order}Ascending`,
  descending: `${order}Descending`,
  first: "ascending",
  labels: { ascending: `${label}, A to Z`, descending: `${label}, Z to A` },
});

export const byTime = (order: string, label: string): ColumnSort => ({
  ascending: `${order}Ascending`,
  descending: `${order}Descending`,
  first: "descending",
  labels: { ascending: `${label}, oldest first`, descending: `${label}, newest first` },
});

export const bySoonest = (order: string, label: string): ColumnSort => ({
  ascending: `${order}Ascending`,
  descending: `${order}Descending`,
  first: "ascending",
  labels: { ascending: `${label}, soonest first`, descending: `${label}, latest first` },
});

export const useListSearch = () => {
  const { q, order, after, state } = ListSearchSchema.parse(useSearch({ strict: false }));
  const navigate = useNavigate();
  const change = (patch: Partial<ListSearch>, replace = false): void =>
    void navigate({ to: ".", search: () => ({ q, order, after, state, ...patch }) as never, replace });
  const query: ListQuery = { search: q[0] ?? "", order: order[0], after: after.at(-1), state: state[0] };
  return { query, pages: after, change };
};

const SearchBox = ({ hint, search, onSearch }: { hint: string; search: string; onSearch: (text: string) => void }) => {
  const [draft, setDraft] = useState(search);
  const [applied, setApplied] = useState(search);
  if (applied !== search) {
    setApplied(search);
    if (search === "") setDraft("");
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <search className="relative w-full sm:w-72">
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        aria-label={hint}
        placeholder={hint}
        className="h-11 bg-card pr-1 pl-9 sm:h-8"
        maxLength={SEARCH_LIMIT}
        value={draft}
        onChange={({ target: { value } }) => {
          setDraft(value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(value.trim()), SEARCH_DELAY_MS);
        }}
      />
    </search>
  );
};

const directionOf = (sort: ColumnSort, order: string | undefined): "ascending" | "descending" | "none" => {
  if (order === sort.ascending) return "ascending";
  if (order === sort.descending) return "descending";
  return "none";
};

const SORT_ICONS = { ascending: ArrowUpIcon, descending: ArrowDownIcon, none: ArrowUpDownIcon };

const SortHead = ({
  sort,
  order,
  onOrder,
  children,
}: {
  sort: ColumnSort;
  order: string | undefined;
  onOrder: (order: string[]) => void;
  children: ReactNode;
}) => {
  const direction = directionOf(sort, order);
  const other = sort.first === "ascending" ? "descending" : "ascending";
  const next = direction === "none" ? [sort[sort.first]] : direction === sort.first ? [sort[other]] : [];
  const Icon = SORT_ICONS[direction];
  return (
    <TableHead aria-sort={direction}>
      <button
        type="button"
        className="-mx-1 inline-flex h-8 items-center gap-1 rounded-md px-1 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => onOrder(next)}
      >
        {children}
        <Icon className={cn("size-3.5", direction === "none" && "text-faint")} aria-hidden />
      </button>
    </TableHead>
  );
};

const PhoneSort = ({
  sorts,
  order,
  standard,
  onOrder,
}: {
  sorts: ColumnSort[];
  order: string | undefined;
  standard: string;
  onOrder: (order: string[]) => void;
}) => (
  <NativeSelect
    aria-label="Sort by"
    className="h-11 flex-1 bg-card sm:hidden"
    value={order ?? ""}
    onChange={({ target }) => onOrder(target.value === "" ? [] : [target.value])}
  >
    <option value="">{standard}</option>
    {sorts.flatMap((sort) =>
      (["ascending", "descending"] as const).map((direction) => (
        <option key={sort[direction]} value={sort[direction]}>
          {sort.labels[direction]}
        </option>
      )),
    )}
  </NativeSelect>
);

export interface ListTableProps<T> {
  page: ListPage<T> | undefined;
  refreshing: boolean;
  pageSize: number;
  columns: ColumnDef<T>[];
  sorts: Record<string, ColumnSort>;
  standard: string;
  standardOrder?: string;
  keyOf: (row: T) => string;
  mobileCell: Record<string, "primary" | "summary" | "action" | undefined>;
  noun: string;
  plural?: string;
  hint: string;
  filters?: ReactNode;
  rowDetail?: (row: T) => ReactNode;
}

export const ListTable = <T,>({
  page,
  refreshing,
  pageSize,
  columns,
  sorts,
  standard,
  standardOrder,
  keyOf,
  mobileCell,
  noun,
  plural = `${noun}s`,
  hint,
  filters,
  rowDetail,
}: ListTableProps<T>) => {
  const { query, pages, change } = useListSearch();
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const top = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const rows = page?.items ?? [];
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  if (page === undefined) return <TableSkeleton rows={8} />;
  const narrowed = query.search !== "" || query.state !== undefined;
  const paged = pages.length > 0 || page.nextCursor !== null;
  const searchable = narrowed || refreshing || paged || rows.length >= SEARCH_FROM_ITEMS;
  const first = pages.length * pageSize + 1;
  const order = query.order ?? standardOrder;
  const setOrder = (next: string[]) => {
    scroller.current?.scrollTo({ top: 0 });
    change({ order: next, after: [] });
  };
  const turnTo = (after: string[]) => {
    if (refreshing) return;
    top.current?.scrollIntoView({ block: "start" });
    scroller.current?.scrollTo({ top: 0 });
    change({ after });
  };
  const amount = `${rows.length} ${rows.length === 1 ? noun : plural}`;
  return (
    <div ref={top} className="grid scroll-mt-4 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {searchable && (
          <SearchBox
            hint={hint}
            search={query.search}
            onSearch={(text) => change({ q: text === "" ? [] : [text], after: [] }, true)}
          />
        )}
        {filters}
        {Object.keys(sorts).length > 0 && (
          <PhoneSort sorts={Object.values(sorts)} order={query.order} standard={standard} onOrder={setOrder} />
        )}
        <span className="ml-auto max-sm:[&>button]:h-11">
          <ColumnsMenu table={table} />
        </span>
      </div>
      {rows.length === 0 ? (
        <Empty className="flex-none rounded-lg border bg-card py-10">
          <EmptyHeader>
            <EmptyTitle>No {plural} match</EmptyTitle>
            <EmptyDescription>Try another word, or show every {noun}.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="secondary" size="sm" onClick={() => change({ q: [], state: [], after: [] })}>
              Show every {noun}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div
          ref={scroller}
          data-mobile-table="true"
          aria-busy={refreshing}
          className={cn(
            "w-full overflow-x-auto rounded-lg border bg-card transition-opacity motion-reduce:transition-none sm:max-h-[70dvh] sm:overflow-y-auto",
            refreshing && "opacity-60",
          )}
        >
          <Table>
            <TableHeader className="sticky top-0 z-10">
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id}>
                  {group.headers.map((header) => {
                    const label = flexRender(header.column.columnDef.header, header.getContext());
                    const sort = sorts[header.column.id];
                    return sort === undefined ? (
                      <TableHead key={header.id}>{label}</TableHead>
                    ) : (
                      <SortHead key={header.id} sort={sort} order={order} onOrder={setOrder}>
                        {label}
                      </SortHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => {
                const detail = rowDetail?.(row.original);
                return (
                  <Fragment key={keyOf(row.original)}>
                    <TableRow>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell
                          key={cell.id}
                          data-label={
                            typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined
                          }
                          data-mobile={mobileCell[cell.column.id]}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                    {detail !== undefined && detail !== null && (
                      <TableRow>
                        <TableCell data-mobile="full" colSpan={row.getVisibleCells().length}>
                          {detail}
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {rows.length > 0 && (
        <nav aria-label={`Pages of ${plural}`} className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="flex-1">{paged ? `${first} to ${first + rows.length - 1}` : amount}</span>
          {paged && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="max-sm:h-11"
                disabled={pages.length === 0}
                onClick={() => turnTo(pages.slice(0, -1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="max-sm:h-11"
                disabled={page.nextCursor === null}
                onClick={() => page.nextCursor !== null && turnTo([...pages, page.nextCursor])}
              >
                Next
              </Button>
            </>
          )}
        </nav>
      )}
    </div>
  );
};
