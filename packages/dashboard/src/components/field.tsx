import type { ReactNode } from "react";

export const Field = ({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error: string | null;
  hint: string | null;
  children: ReactNode;
}) => (
  <div className="grid gap-1 text-body">
    <label htmlFor={id} className="font-label">
      {label}
    </label>
    {children}
    {error !== null && (
      <p id={`${id}-error`} className="text-dense font-label text-destructive">
        {error}
      </p>
    )}
    {error === null && hint !== null && <p className="text-dense text-muted-foreground">{hint}</p>}
  </div>
);
