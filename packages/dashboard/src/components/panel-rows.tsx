import type { ReactNode } from "react";

export const Rows = ({ children }: { children: ReactNode }) => (
  <ul className="grid grid-cols-[minmax(0,1fr)] divide-y rounded-lg border px-3 text-sm">{children}</ul>
);

export const Row = ({ title, aside, children }: { title: ReactNode; aside: ReactNode; children?: ReactNode }) => (
  <li className="grid grid-cols-[minmax(0,1fr)] gap-1 py-2">
    <span className="flex items-center justify-between gap-3">
      <span>{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{aside}</span>
    </span>
    {children}
  </li>
);

export const Nothing = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);
