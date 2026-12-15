import type { Member } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { cn } from "../lib";

const ROLE_TINT: Partial<Record<Member["role"], string>> = {
  Owner: "[--c:var(--fabric-accent)]",
  Member: "[--c:var(--fabric-faint)]",
};

export const RoleBadge = ({ role }: { role: Member["role"] }) => (
  <span
    className={cn(
      "tint inline-flex items-center rounded-md px-2 py-0.5 text-dense font-label",
      ROLE_TINT[role] ?? "[--c:var(--fabric-warn)]",
    )}
  >
    {role === "Unrecognised" ? UNRECOGNISED_LABEL : role}
  </span>
);
