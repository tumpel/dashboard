import { SessionLifecycleTimeoutsSchema } from "@tumpel/schemas";
import { useId } from "react";
import type { SessionLifecycleRead, SessionLifecycleTimeouts } from "../api/port";
import { Field } from "../components/field";
import { Input } from "../components/ui/input";
import { wholeNumberOf } from "../fleet";

export const LIFECYCLE_KEYS = ["idleSeconds", "suspendedSeconds", "stoppedSeconds"] as const;
export type LifecycleKey = (typeof LIFECYCLE_KEYS)[number];

export type LifecycleSetting = SessionLifecycleTimeouts;
export type LifecycleDrafts = Record<LifecycleKey, string>;

export type InheritedFrom = "tenant" | "default";
export type Inherited = Record<LifecycleKey, { seconds: number; from: InheritedFrom }>;

export const DEFAULT_LIFECYCLE_SECONDS = 300;

const layerOf = ({ timeouts, resolved }: SessionLifecycleRead, key: LifecycleKey): Inherited[LifecycleKey] => ({
  seconds: resolved[key],
  from: timeouts[key] === undefined ? "default" : "tenant",
});

export const inheritedOf = (read: SessionLifecycleRead): Inherited => ({
  idleSeconds: layerOf(read, "idleSeconds"),
  suspendedSeconds: layerOf(read, "suspendedSeconds"),
  stoppedSeconds: layerOf(read, "stoppedSeconds"),
});

export const draftsOf = (setting: LifecycleSetting): LifecycleDrafts => ({
  idleSeconds: setting.idleSeconds === undefined ? "" : String(setting.idleSeconds),
  suspendedSeconds: setting.suspendedSeconds === undefined ? "" : String(setting.suspendedSeconds),
  stoppedSeconds: setting.stoppedSeconds === undefined ? "" : String(setting.stoppedSeconds),
});

export const settingOf = (drafts: LifecycleDrafts): LifecycleSetting =>
  Object.fromEntries(LIFECYCLE_KEYS.flatMap((key) => (drafts[key] === "" ? [] : [[key, Number(drafts[key])]])));

export const LIFECYCLE_LABELS: Record<LifecycleKey, { label: string; step: string }> = {
  idleSeconds: {
    label: "Idle to suspended",
    step: "How long a session waits after its last turn before it leaves memory.",
  },
  suspendedSeconds: { label: "Suspended to stopped", step: "How long a suspended session keeps its disk on the host." },
  stoppedSeconds: { label: "Stopped to archived", step: "How long a stopped session keeps its snapshots." },
};

export const secondsLabel = (seconds: number): string => {
  if (seconds % 86_400 === 0) return `${seconds} seconds (${seconds / 86_400} ${seconds === 86_400 ? "day" : "days"})`;
  if (seconds % 3_600 === 0) return `${seconds} seconds (${seconds / 3_600} ${seconds === 3_600 ? "hour" : "hours"})`;
  if (seconds % 60 === 0) return `${seconds} seconds (${seconds / 60} ${seconds === 60 ? "minute" : "minutes"})`;
  return `${seconds} seconds`;
};

const TIMEOUT_SCHEMAS = {
  idleSeconds: SessionLifecycleTimeoutsSchema.shape.idleSeconds.unwrap(),
  suspendedSeconds: SessionLifecycleTimeoutsSchema.shape.suspendedSeconds.unwrap(),
  stoppedSeconds: SessionLifecycleTimeoutsSchema.shape.stoppedSeconds.unwrap(),
};

export const draftError = (key: LifecycleKey, text: string): string | null => {
  if (text === "" || wholeNumberOf(text, TIMEOUT_SCHEMAS[key]) !== null) return null;
  return "Enter whole seconds, 1 or more, for example 300.";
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
        const error = errors[key] ?? draftError(key, drafts[key]);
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
