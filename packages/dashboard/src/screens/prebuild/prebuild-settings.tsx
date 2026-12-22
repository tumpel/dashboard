import { PencilIcon } from "lucide-react";
import { useState } from "react";
import type { PrebuildSettingsPatch } from "../../api/port";
import { Field } from "../../components/field";
import { Button } from "../../components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import type { PrebuildSettings } from "./model";

type SettingKey = keyof PrebuildSettings;

const SETTINGS: { key: SettingKey; label: string; hint: string; min: number }[] = [
  {
    key: "failureLimit",
    label: "Failed builds before Failed",
    hint: "Failed builds in a row that stop automatic builds for a repository.",
    min: 1,
  },
  {
    key: "keptBaseImages",
    label: "Kept base images",
    hint: "The newest base images Tumpel keeps. A prebuild on an older one fails to start, and its repository rebuilds.",
    min: 1,
  },
  {
    key: "maxSecretSets",
    label: "Secret sets per repository",
    hint: "The most secret sets one repository's builds can get.",
    min: 0,
  },
];

const fieldError = (text: string, min: number): string | null =>
  /^\d+$/.test(text) && Number(text) >= min ? null : `Enter a whole number of ${min} or more, for example ${min + 2}.`;

export const PrebuildSettingsCard = ({
  settings,
  isOwner,
  onSave,
}: {
  settings: PrebuildSettings;
  isOwner: boolean;
  onSave: (patch: PrebuildSettingsPatch) => Promise<unknown>;
}) => {
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<Partial<Record<SettingKey, string>>>({});
  const [failed, setFailed] = useState<SettingKey | null>(null);

  const open = () => {
    setEdits({});
    setFailed(null);
    setEditing(true);
  };

  const commit = (key: SettingKey, min: number) => {
    const text = edits[key];
    if (text === undefined || fieldError(text, min) !== null) return;
    setFailed(null);
    onSave({ [key]: Number(text) }).then(
      () =>
        setEdits((current) => {
          const { [key]: _saved, ...rest } = current;
          return current[key] === text ? rest : current;
        }),
      () => setFailed(key),
    );
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Prebuilds</CardTitle>
        <CardDescription>Limits for every repository's prebuilds in this tenant.</CardDescription>
        <CardAction>
          <Button
            variant="secondary"
            size="sm"
            disabled={!isOwner}
            aria-describedby={isOwner ? undefined : "prebuild-limits-owner-only"}
            onClick={open}
          >
            <PencilIcon aria-hidden /> Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!isOwner && (
          <p id="prebuild-limits-owner-only" className="text-sm text-muted-foreground">
            Only an Owner changes these limits.
          </p>
        )}
        <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[14rem_minmax(0,1fr)]">
          {SETTINGS.map((setting) => (
            <div key={setting.key} className="contents">
              <dt className="text-muted-foreground">{setting.label}</dt>
              <dd className="font-medium">{settings[setting.key]}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-[17px] font-semibold">Prebuilds</SheetTitle>
            <SheetDescription>
              Changes save when you leave a field. A lower number of kept base images applies at the next release.
            </SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-4">
            {SETTINGS.map(({ key, label, hint, min }) => {
              const id = `prebuild-limit-${key}`;
              const text = edits[key] ?? String(settings[key]);
              const invalid = fieldError(text, min);
              const error = invalid ?? (failed === key ? "The change did not save." : null);
              return (
                <div key={key} className="grid gap-2">
                  <Field id={id} label={label} error={error} hint={hint}>
                    <Input
                      id={id}
                      inputMode="numeric"
                      className="w-32"
                      aria-invalid={error !== null}
                      value={text}
                      onChange={(event) => setEdits({ ...edits, [key]: event.target.value })}
                      onBlur={() => commit(key, min)}
                    />
                  </Field>
                  {failed === key && invalid === null && (
                    <div>
                      <Button size="sm" variant="outline" onClick={() => commit(key, min)}>
                        Retry
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </Card>
  );
};
