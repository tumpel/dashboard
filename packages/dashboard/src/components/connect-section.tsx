import type { ReactNode } from "react";
import { Badge } from "./ui/badge";

export type ConnectState = "Connected" | "NotConnected" | "SettingUp" | "Failed" | "Unchanged";

const BADGES: Record<ConnectState, string> = {
  Connected: "Connected",
  NotConnected: "Not connected",
  SettingUp: "Setting up",
  Failed: "Failed",
  Unchanged: "Unchanged",
};

export const ConnectSection = ({
  label,
  state,
  children,
}: {
  label: string;
  state: ConnectState;
  children: ReactNode;
}) => (
  <section className="grid gap-2 rounded-lg border bg-card p-4" aria-label={label}>
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="font-semibold">{label}</h2>
      <Badge
        variant={state === "Failed" ? "destructive" : "outline"}
        className={state === "Connected" ? "tint [--c:var(--fabric-good)]" : undefined}
      >
        {BADGES[state]}
      </Badge>
    </div>
    {children}
  </section>
);
