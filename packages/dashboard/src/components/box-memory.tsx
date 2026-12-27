import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react";
import { BOX_MEMORY_RULE, type MemoryLevel } from "../box-memory";
import { cn } from "../lib";
import { Input } from "./ui/input";

export const MemoryInput = ({
  id,
  text,
  invalid,
  placeholder,
  autoFocus,
  onChange,
}: {
  id: string;
  text: string;
  invalid: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (text: string) => void;
}) => (
  <Input
    id={id}
    ref={(input) => input?.setCustomValidity(invalid ? BOX_MEMORY_RULE : "")}
    inputMode="numeric"
    className="max-w-40"
    placeholder={placeholder}
    autoFocus={autoFocus}
    value={text}
    aria-invalid={invalid}
    aria-describedby={invalid ? `${id}-error` : undefined}
    onChange={(event) => onChange(event.target.value)}
  />
);

const LEVELS: Record<MemoryLevel, { bar: string; icon: string; label: string | null }> = {
  Fine: { bar: "bg-primary", icon: "", label: null },
  LittleRoom: { bar: "bg-warning", icon: "text-warning", label: "Little room left" },
  Full: {
    bar: "bg-destructive",
    icon: "text-destructive",
    label: "The box was full. A program may have been stopped.",
  },
  RanOut: { bar: "bg-destructive", icon: "text-destructive", label: "Ran out of memory" },
  AtTheLimit: { bar: "bg-destructive", icon: "text-destructive", label: "At the limit" },
  MoreThanReserved: { bar: "bg-warning", icon: "text-warning", label: "More than the persona reserves" },
};

const isRed = (level: MemoryLevel): boolean => LEVELS[level].bar === "bg-destructive";

export const MemoryBar = ({
  usedMib,
  reservedMib,
  level,
  className,
}: {
  usedMib: number;
  reservedMib: number;
  level: MemoryLevel;
  className?: string;
}) => (
  <span aria-hidden className={cn("block h-1.5 overflow-hidden rounded-full bg-muted", className)}>
    <span
      className={cn("block h-full rounded-full", LEVELS[level].bar)}
      style={{ width: `${isRed(level) ? 100 : Math.min(100, (usedMib / reservedMib) * 100)}%` }}
    />
  </span>
);

export const MemoryLevelLabel = ({ level }: { level: MemoryLevel }) => {
  const { icon, label } = LEVELS[level];
  if (label === null) return null;
  const Icon = isRed(level) ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Icon className={cn("size-3.5 shrink-0", icon)} aria-hidden />
      {label}
    </span>
  );
};
