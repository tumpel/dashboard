import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { useState } from "react";
import { ColumnsMenu } from "./columns-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

export const ResourceTable = <T,>({
  rows,
  columns,
  keyOf,
  mobileCell,
  noun,
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  keyOf: (row: T) => string;
  mobileCell: Record<string, "primary" | "summary" | "action" | undefined>;
  noun: string;
}) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? noun : `${noun}s`}
        </span>
        <ColumnsMenu table={table} />
      </div>
      <div
        data-mobile-table="true"
        className="w-full overflow-x-auto rounded-lg border bg-card sm:max-h-[70dvh] sm:overflow-y-auto"
      >
        <Table>
          <TableHeader className="sticky top-0 z-10">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={keyOf(row.original)}>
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
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
