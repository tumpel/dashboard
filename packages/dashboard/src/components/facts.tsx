import type { ReactNode } from "react";
import { DescriptionList } from "./ui/description-list";

export const Facts = ({ facts }: { facts: Record<string, ReactNode> }) => (
  <DescriptionList
    labelWidth="8rem"
    className="grid-cols-[var(--label-width)_minmax(0,1fr)] items-baseline gap-y-1.5 max-sm:[&_dd_a]:-my-3"
    items={Object.entries(facts).map(([label, value]) => ({ label, value }))}
  />
);
