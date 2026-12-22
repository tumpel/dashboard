import type { ReactNode } from "react";

export const ReadSection = ({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <section className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-4">
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h3 className="text-body font-label">{title}</h3>
        {description !== undefined && <p className="text-xs text-faint">{description}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);
