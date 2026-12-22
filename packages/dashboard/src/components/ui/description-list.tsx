import { cn } from "cn";
import type { CSSProperties, ReactNode } from "react";

export type Description = { label: string; value: ReactNode };

function DescriptionList({
  items,
  labelWidth = "10rem",
  className,
}: {
  items: Description[];
  labelWidth?: string;
  className?: string;
}) {
  return (
    <dl
      style={{ "--label-width": labelWidth } as CSSProperties}
      className={cn("grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[var(--label-width)_minmax(0,1fr)]", className)}
    >
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0 wrap-anywhere max-sm:mb-1">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export { DescriptionList };
