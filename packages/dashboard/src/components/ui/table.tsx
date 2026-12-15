import type { ComponentProps } from "react";
import { cn } from "../../lib";

type TableProps = ComponentProps<"table"> & { mobile?: boolean; wrapClassName?: string };

type TableCellProps = ComponentProps<"td"> & {
  label?: string;
  mobile?: "primary" | "summary" | "action" | "full";
};

export const Table = ({ className, wrapClassName, mobile, ...props }: TableProps) => (
  <div
    className={cn("w-full overflow-x-auto rounded-lg border bg-card", wrapClassName)}
    data-mobile-table={mobile || undefined}
  >
    <table className={cn("w-full caption-bottom text-dense", className)} {...props} />
  </div>
);

export const TableHeader = ({ className, ...props }: ComponentProps<"thead">) => (
  <thead className={cn("bg-muted", className)} {...props} />
);

export const TableBody = (props: ComponentProps<"tbody">) => <tbody {...props} />;

export const TableRow = ({ className, ...props }: ComponentProps<"tr">) => (
  <tr className={cn("border-b last:border-0 hover:bg-accent/50", className)} {...props} />
);

export const TableHead = ({ className, ...props }: ComponentProps<"th">) => (
  <th
    className={cn("h-9 px-3 text-left align-middle text-xs font-medium text-muted-foreground", className)}
    {...props}
  />
);

export const TableCell = ({ className, label, mobile, ...props }: TableCellProps) => (
  <td className={cn("px-3 py-2 align-middle", className)} data-label={label} data-mobile={mobile} {...props} />
);
