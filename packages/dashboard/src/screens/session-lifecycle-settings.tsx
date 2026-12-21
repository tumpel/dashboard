import { PencilIcon } from "lucide-react";
import { useState } from "react";
import type { SessionLifecycleRead } from "../api/port";
import { Button } from "../components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../components/ui/sheet";
import {
  DEFAULT_LIFECYCLE_SECONDS,
  draftError,
  draftsOf,
  type Inherited,
  LIFECYCLE_KEYS,
  LIFECYCLE_LABELS,
  type LifecycleDrafts,
  type LifecycleKey,
  type LifecycleSetting,
  LifecycleTimeoutFields,
  secondsLabel,
  settingOf,
} from "./lifecycle-timeouts";

const builtIn = ({ timeouts, resolved }: SessionLifecycleRead, key: LifecycleKey): Inherited[LifecycleKey] => ({
  seconds: timeouts[key] === undefined ? resolved[key] : DEFAULT_LIFECYCLE_SECONDS,
  from: "default",
});

const builtInDefaults = (read: SessionLifecycleRead): Inherited => ({
  idleSeconds: builtIn(read, "idleSeconds"),
  suspendedSeconds: builtIn(read, "suspendedSeconds"),
  stoppedSeconds: builtIn(read, "stoppedSeconds"),
});

export const SessionLifecycleSettings = ({
  read,
  isOwner,
  onSave,
}: {
  read: SessionLifecycleRead;
  isOwner: boolean;
  onSave: (next: LifecycleSetting) => Promise<unknown>;
}) => {
  const setting = read.timeouts;
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<LifecycleDrafts>(draftsOf(setting));
  const [failed, setFailed] = useState<LifecycleKey | null>(null);

  const commit = (key: LifecycleKey, next: LifecycleDrafts) => {
    if (draftError(next[key]) !== null || next[key] === draftsOf(setting)[key]) return;
    setFailed(null);
    onSave(settingOf(next)).catch(() => setFailed(key));
  };

  return (
    <section aria-labelledby="session-lifecycle-heading" className="grid max-w-2xl gap-4 rounded-lg border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="session-lifecycle-heading" className="font-semibold">
            Session lifecycle
          </h2>
          <p className="text-sm text-muted-foreground">
            How long a session waits in each state before it moves on. A persona can set its own times.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={!isOwner}
          aria-describedby={isOwner ? undefined : "session-lifecycle-owner-only"}
          onClick={() => setEditing(true)}
        >
          <PencilIcon aria-hidden /> Edit
        </Button>
      </div>
      {!isOwner && (
        <p id="session-lifecycle-owner-only" className="text-sm text-muted-foreground">
          Only an Owner changes these times.
        </p>
      )}
      <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)]">
        {LIFECYCLE_KEYS.map((key) => (
          <div key={key} className="contents">
            <dt className="text-muted-foreground">{LIFECYCLE_LABELS[key].label}</dt>
            <dd className="grid gap-0.5">
              <span className="font-medium">{secondsLabel(read.resolved[key])}</span>
              <span className="text-xs text-muted-foreground">
                {setting[key] === undefined ? "Built-in default" : "Set for the tenant"}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-[17px] font-semibold">Session lifecycle</SheetTitle>
            <SheetDescription className="text-sm text-muted-foreground">
              Changes save when you leave a field. A session keeps the time it had when it entered its state.
            </SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-4">
            <LifecycleTimeoutFields
              drafts={drafts}
              inherited={builtInDefaults(read)}
              errors={failed === null ? {} : { [failed]: "The change did not save." }}
              onChange={(key, text) => setDrafts({ ...drafts, [key]: text })}
              onCommit={(key) => commit(key, drafts)}
            />
            {failed !== null && (
              <div>
                <Button size="sm" variant="outline" onClick={() => commit(failed, drafts)}>
                  Retry
                </Button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
};
