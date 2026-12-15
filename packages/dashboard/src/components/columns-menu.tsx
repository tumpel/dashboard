import type { Table } from "@tanstack/react-table";
import { Columns3Icon } from "lucide-react";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "./ui/dropdown-menu";

export const ColumnsMenu = <T,>({ table }: { table: Table<T> }) => (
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
);
