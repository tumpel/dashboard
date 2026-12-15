import type { ReactNode } from "react";
import { logoSrc } from "./logo";

export const EmptyState = ({ title, detail, action }: { title: string; detail: string; action: ReactNode }) => (
  <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card px-6 py-10 text-center">
    <img src={logoSrc} alt="" width={48} height={48} />
    <h3 className="text-body font-label">{title}</h3>
    <p className="max-w-md text-body text-muted-foreground">{detail}</p>
    {action}
  </div>
);
