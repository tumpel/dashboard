import { PencilIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { SessionLifecycleRead } from "../api/port";
import { Button } from "../components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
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
  onSave: (next: LifecycleSetting) => Promise<SessionLifecycleRead>;
}) => {
  const setting = read.timeouts;
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<LifecycleDrafts>(draftsOf(setting));
  const [failed, setFailed] = useState<LifecycleKey | null>(null);
  const confirmed = useRef(setting);
  confirmed.current = setting;
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const open = () => {
    setDrafts(draftsOf(setting));
    setFailed(null);
    setEditing(true);
  };

  const commit = (key: LifecycleKey, text: string) => {
    if (draftError(key, text) !== null) return;
    queue.current = queue.current.then(() => {
      const { [key]: stored, ...rest } = confirmed.current;
      const next: LifecycleSetting = text === "" ? rest : { ...rest, [key]: Number(text) };
      if (stored === next[key]) return;
      return onSave(next).then(
        (saved) => {
          confirmed.current = saved.timeouts;
          setFailed(null);
        },
        () => setFailed(key),
      );
    });
  };

  return (| null>(null);

  const commit = (key: LifecycleKey, next: LifecycleDrafts) => {
    if (draftError(next[key]) !== null || next[key] === draftsOf(setting)[key]) return;
    setFailed(null);
    onSave(settingOf(next)).catch(() => setFailed(key));
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Session lifecycle</CardTitle>
        <CardDescription>
          How long a session waits in each state before it moves on. A persona can set its own times.
        </CardDescription>
        <CardAction>
          <Button
            variant="secondary"
            size="sm"
            disabled={!isOwner}
            aria-describedby={isOwner ? undefined : "session-lifecycle-owner-only"}
            onClick={open}
          >
            <PencilIcon aria-hidden /> Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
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
      </CardContent>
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
              onCommit={(key) => commit(key, drafts[key])}
            />
            {failed !== null && (
              <div>
                <Button size="sm" variant="outline" onClick={() => commit(failed, drafts[failed])}>
                  Retry
                </Button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </Card>
  );
};
