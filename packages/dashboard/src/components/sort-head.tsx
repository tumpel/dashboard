import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib";
import type { SortDirection } from "../list-search";
import { TableHead } from "./ui/table";

const SORT_ICONS = { ascending: ArrowUpIcon, descending: ArrowDownIcon, none: ArrowUpDownIcon };

export const SortHead = ({
  direction,
  onSort,
  className,
  children,
}: {
  direction: SortDirection | "none";
  onSort: () => void;
  className?: string;
  children: ReactNode;
}) => {
  const Icon = SORT_ICONS[direction];
  return (
    <TableHead aria-sort={direction} className={className}>
      <button
        type="button"
        className="-mx-1 inline-flex min-h-8 items-center gap-1 rounded-md px-1 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onSort}
      >
        {children}
        <Icon className={cn("size-3.5 shrink-0", direction === "none" && "text-faint")} aria-hidden />
      </button>
    </TableHead>
  );
};
