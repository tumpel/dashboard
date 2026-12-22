import { Link } from "@tanstack/react-router";
import type { Wording } from "../../api/wording";
import { ProblemCard } from "../../components/problem-block";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import type { PrebuildConfiguration, PrebuildState } from "./model";
import { PrebuildStatusBadge } from "./status";

const CHOICE_HINT: Partial<Record<PrebuildState | "None" | "NotRead", string>> = {
  None: "This repository has no prebuild, so the session installs its dependencies itself.",
  NotRead: "The session installs its dependencies itself, even when the repository has a prebuild.",
  Pending: "The first prebuild is still building, so the session installs its dependencies itself.",
  Active: "The session starts from the newest prebuild and skips the install when the key files match.",
  Inactive: "The prebuild is inactive, so the session installs its dependencies itself.",
  Failing: "The prebuild is failing, so a start with it is refused. Start without it to fix the cause.",
  Failed: "Builds stopped after too many failures, so a start with it is refused. Start without it to fix the cause.",
};

export const NoPrebuildChoice = ({
  tenantId,
  configuration,
  checked,
  disabled,
  onChange,
}: {
  tenantId: string;
  configuration: PrebuildConfiguration | null | undefined;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const state = configuration === undefined ? "NotRead" : (configuration?.status.state ?? "None");
  return (
    <div className="grid gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Prebuild</span>
        {configuration === null && <span className="text-muted-foreground">none</span>}
        {configuration && (
          <>
            <PrebuildStatusBadge state={configuration.status.state} />
            <Link
              to="/t/$tenantId/prebuilds/$prebuildConfigurationId"
              params={{ tenantId, prebuildConfigurationId: configuration.prebuildConfigurationId }}
              className="text-primary underline-offset-4 hover:underline"
            >
              Open
            </Link>
          </>
        )}
      </div>
      <label htmlFor="start-without-prebuild" className="flex items-start gap-3">
        <Checkbox
          id="start-without-prebuild"
          className="mt-0.5"
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
        />
        <span className="grid gap-0.5">
          <span className="font-medium">Start without prebuild</span>
          <span className="text-xs text-muted-foreground">
            {checked
              ? "The session starts on the plain base image and installs everything itself, on every box it ever boots."
              : (CHOICE_HINT[state] ?? "The dashboard does not recognise this prebuild's status.")}
          </span>
        </span>
      </label>
    </div>
  );
};

export const PREBUILD_REFUSAL_CODES: ReadonlySet<string> = new Set(["PrebuildFailing", "PrebuildFailed"]);

export const PrebuildRefusal = ({
  tenantId,
  wording,
  configuration,
  pending,
  onStartWithoutPrebuild,
}: {
  tenantId: string;
  wording: Wording;
  configuration: PrebuildConfiguration | null;
  pending: boolean;
  onStartWithoutPrebuild: () => void;
}) => (
  <ProblemCard
    wording={wording}
    actions={
      <>
        <Button size="sm" disabled={pending} onClick={onStartWithoutPrebuild}>
          {pending ? "Starting..." : "Start without prebuild"}
        </Button>
        {configuration !== null && (
          <Button
            size="sm"
            variant="outline"
            render={
              <Link
                to="/t/$tenantId/prebuilds/$prebuildConfigurationId"
                params={{ tenantId, prebuildConfigurationId: configuration.prebuildConfigurationId }}
              />
            }
          >
            Open prebuild
          </Button>
        )}
      </>
    }
  />
);
