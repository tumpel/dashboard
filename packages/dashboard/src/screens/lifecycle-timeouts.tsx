import { useId } from "react";
import { Field } from "../components/field";
import { Input } from "../components/ui/input";

export const LIFECYCLE_KEYS = ["idleSeconds", "suspendedSeconds", "stoppedSeconds"] as const;
export type LifecycleKey = (typeof LIFECYCLE_KEYS)[number];

export type LifecycleSeconds = Record<LifecycleKey, number>;
export type LifecycleSetting = Partial<LifecycleSeconds>;
export type LifecycleDrafts = Record<LifecycleKey, string>;

export type InheritedFrom = "tenant" | "default";
export type Inherited = Record<LifecycleKey, { seconds: number; from: InheritedFrom }>;

export const DEFAULT_LIFECYCLE_SECONDS = 300;

export const LIFECYCLE_LABELS: Record<LifecycleKey, { label: string; step: string }> = {
  idleSeconds: { label: "Idle to suspended", step: "How long a session waits after its last turn before it leaves memory." },
  suspendedSeconds: { label: "Suspended to stopped", step: "How long a suspended session keeps its disk on the host." },
  stoppedSeconds: { label: "Stopped to archived", step: "How long a stopped session keeps its snapshots." },
};

export const secondsLabel = (seconds: number): string => {
  if (seconds % 86_400 === 0) return `${seconds} seconds (${seconds / 86_400} ${seconds === 86_400 ? "day" : "days"})`;
  if (seconds % 3_600 === 0) return `${seconds} seconds (${seconds / 3_600} ${seconds === 3_600 ? "hour" : "hours"})`;
  if (seconds % 60 === 0) return `${seconds} seconds (${seconds / 60} ${seconds === 60 ? "minute" : "minutes"})`;
  return `${seconds} seconds`;
};

const MAX_SECONDS = 2_147_483_647;

export const draftError = (text: string): string | null => {
  if (text === "") return null;
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > MAX_SECONDS) {
    return "Enter whole seconds, 1 or more, for example 300.";
  }
  return null;
};

const hintOf = (key: LifecycleKey, inherited: Inherited): string => {
  const { seconds, from } = inherited[key];
  const source = from === "tenant" ? "the tenant's" : "the built-in default of";
  return `Leave empty to use ${source} ${secondsLabel(seconds)}.`;
};

export const LifecycleTimeoutFields = ({
  drafts,
  inherited,
  errors = {},
  disabled = false,
  onChange,
  onCommit,
}: {
  drafts: LifecycleDrafts;
  inherited: Inherited;
  errors?: Partial<Record<LifecycleKey, string>>;
  disabled?: boolean;
  onChange: (key: LifecycleKey, text: string) => void;
  onCommit?: (key: LifecycleKey) => void;
}) => {
  const base = useId();
  return (
    <>
      {LIFECYCLE_KEYS.map((key) => {
        const id = `${base}-${key}`;
        const error = errors[key] ?? draftError(drafts[key]);
        return (
          <Field
            key={key}
            id={id}
            label={`${LIFECYCLE_LABELS[key].label} (seconds)`}
            error={error}
            hint={`${LIFECYCLE_LABELS[key].step} ${hintOf(key, inherited)}`}
          >
            <Input
              id={id}
              inputMode="numeric"
              className="max-w-40 font-mono"
              placeholder={String(inherited[key].seconds)}
              value={drafts[key]}
              disabled={disabled}
              aria-invalid={error !== null}
              aria-describedby={error === null ? undefined : `${id}-error`}
              onChange={(event) => onChange(key, event.target.value)}
              onBlur={() => onCommit?.(key)}
            />
          </Field>
        );
      })}
    </>
  );
};
