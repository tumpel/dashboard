import { PencilIcon } from "lucide-react";
import { useState } from "react";
import { Field } from "../../components/field";
import { Button } from "../../components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import type { PrebuildSettings } from "./model";

type SettingKey = keyof PrebuildSettings;

const SETTINGS: { key: SettingKey; label: string; hint: string; min: number; defaultValue: number }[] = [
  {
    key: "failureLimit",
    label: "Failed builds before Failed",
    hint: "Failed builds in a row that stop automatic builds for a repository.",
    min: 1,
    defaultValue: 10,
  },
  {
    key: "keptBaseImages",
    label: "Kept base images",
    hint: "The newest base images Tumpel keeps. A prebuild on an older one fails to start, and its repository rebuilds.",
    min: 1,
    defaultValue: 3,
  },
  {
    key: "maxSecretSets",
    label: "Secret sets per repository",
    hint: "The most secret sets one repository's builds can get.",
    min: 0,
    defaultValue: 100,
  },
];

const fieldError = (text: string, min: number): string | null =>
  /^\d+$/.test(text) && Number(text) >= min ? null : `Enter a whole number of ${min} or more, for example ${min + 2}.`;

export const PrebuildSettingsCard = ({
  settings,
  isOwner,
  initialEditing = false,
  failedKey = null,
}: {
  settings: PrebuildSettings;
  isOwner: boolean;
  initialEditing?: boolean;
  failedKey?: SettingKey | null;
}) => {
  const [editing, setEditing] = useState(initialEditing);
  const [drafts, setDrafts] = useState<Record<SettingKey, string>>({
    failureLimit: String(settings.failureLimit),
    keptBaseImages: String(settings.keptBaseImages),
    maxSecretSets: String(settings.maxSecretSets),
  });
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
            onClick={() => setEditing(true)}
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
              <dd className="grid gap-0.5">
                <span className="font-medium">{settings[setting.key]}</span>
                <span className="text-xs text-muted-foreground">
                  {settings[setting.key] === setting.defaultValue
                    ? "Built-in default"
                    : `Default ${setting.defaultValue}`}
                </span>
              </dd>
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
            {SETTINGS.map((setting) => {
              const id = `prebuild-limit-${setting.key}`;
              const invalid = fieldError(drafts[setting.key], setting.min);
              const error = invalid ?? (failedKey === setting.key ? "The change did not save." : null);
              return (
                <div key={setting.key} className="grid gap-2">
                  <Field
                    id={id}
                    label={setting.label}
                    error={error}
                    hint={`${setting.hint} Default ${setting.defaultValue}.`}
                  >
                    <Input
                      id={id}
                      inputMode="numeric"
                      className="w-32"
                      aria-invalid={error !== null}
                      value={drafts[setting.key]}
                      onChange={(event) => setDrafts({ ...drafts, [setting.key]: event.target.value })}
                    />
                  </Field>
                  {failedKey === setting.key && invalid === null && (
                    <div>
                      <Button size="sm" variant="outline">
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
