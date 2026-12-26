import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import type { ListPage } from "../api/port";
import { cn } from "../lib";
import { type ColumnSort, LIST_PAGE_SIZE, type ListSearch, orderAfter, type SortDirection } from "../list-search";
import { ColumnsMenu } from "./columns-menu";
import { LIST_SEARCH_WIDTH, SearchBox } from "./search-box";
import { SortHead } from "./sort-head";
import { TableSkeleton } from "./table-skeleton";
import { Button } from "./ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./ui/empty";
import { NativeSelect } from "./ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

export const SEARCH_FROM_ITEMS = 10;
const DIRECTIONS: readonly SortDirection[] = ["ascending", "descending"];
const STICKY = "sm:sticky sm:right-0 sm:bg-card sm:text-right";

const directionOf = (sort: ColumnSort, order: string): SortDirection | "none" =>
  DIRECTIONS.find((direction) => sort[direction] === order) ?? "none";

export type MobileCell = Record<string, "primary" | "summary" | "action" | undefined>;

export const ListTable = <T,>({
  list,
  page,
  refreshing = false,
  columns,
  keyOf,
  mobileCell,
  noun,
  plural = `${noun}s`,
  hint,
  filters,
  rowDetail,
}: {
  list: ListSearch;
  page: ListPage<T> | undefined;
  refreshing?: boolean;
  columns: ColumnDef<T>[];
  keyOf: (row: T) => string;
  mobileCell: MobileCell;
  noun: string;
  plural?: string;
  hint?: string;
  filters?: ReactNode;
  rowDetail?: (row: T) => ReactNode;
}) => {
  const { sorts, standardOrder, search, order, pages, narrowed, change } = list;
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
  const pastEnd = page !== undefined && !refreshing && rows.length === 0 && pages.length > 0;
  useEffect(() => {
    if (pastEnd) change({ after: pages.slice(0, -1) }, true);
  }, [pastEnd, pages, change]);
  if (page === undefined || pastEnd) return <TableSkeleton rows={8} />;
  const paged = pages.length > 0 || page.nextCursor !== null;
  const searchable = narrowed || refreshing || paged || rows.length >= SEARCH_FROM_ITEMS;
  const first = pages.length * LIST_PAGE_SIZE + 1;
  const sortBy = (next: string) => {
    scroller.current?.scrollTo({ top: 0 });
    change({ order: next === standardOrder ? [] : [next] });
  };
  const turnTo = (after: string[]) => {
    if (refreshing) return;
    top.current?.scrollIntoView({ block: "start" });
    scroller.current?.scrollTo({ top: 0 });
    change({ after });
  };
  return (
    <div ref={top} className="grid scroll-mt-4 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {hint !== undefined && searchable && (
          <SearchBox
            hint={hint}
            search={search}
            onSearch={(text) => change({ q: text === "" ? [] : [text] }, true)}
            className={LIST_SEARCH_WIDTH}
          />
        )}
        {filters}
        <NativeSelect
          aria-label="Sort by"
          className="h-11 flex-1 bg-card sm:hidden"
          value={order}
          onChange={({ target }) => sortBy(target.value)}
        >
          {Object.values(sorts).flatMap((sort) =>
            DIRECTIONS.map((direction) => (
              <option key={sort[direction]} value={sort[direction]}>
                {sort.labels[direction]}
              </option>
            )),
          )}
        </NativeSelect>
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
            <Button variant="secondary" size="sm" onClick={() => change({ q: [], state: [] })}>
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
                      <TableHead key={header.id} className={cn(mobileCell[header.column.id] === "action" && STICKY)}>
                        {label}
                      </TableHead>
                    ) : (
                      <SortHead
                        key={header.id}
                        direction={directionOf(sort, order)}
                        onSort={() => sortBy(orderAfter(sort, order, standardOrder))}
                      >
                        {label}
                      </SortHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => {
                const detail = rowDetail?.(row.original) ?? null;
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
                          className={cn(mobileCell[cell.column.id] === "action" && STICKY)}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                    {detail !== null && (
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
          <span className="flex-1">
            {paged
              ? `${first} to ${first + rows.length - 1}${page.total === undefined ? "" : ` of ${page.total}`}`
              : `${rows.length} ${rows.length === 1 ? noun : plural}`}
          </span>
          {paged && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="data-disabled:opacity-50 max-sm:h-11"
                focusableWhenDisabled
                disabled={pages.length === 0}
                onClick={() => turnTo(pages.slice(0, -1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="data-disabled:opacity-50 max-sm:h-11"
                focusableWhenDisabled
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
