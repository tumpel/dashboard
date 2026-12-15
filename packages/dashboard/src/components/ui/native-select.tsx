import { cn } from "cn";
import type { ComponentProps } from "react";

export const NativeSelect = ({ className, ...props }: ComponentProps<"select">) => (
  <select
    className={cn(
      "h-8 w-full min-w-0 rounded-md border border-input bg-field px-2.5 text-body outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
      className,
    )}
    {...props}
  />
);
