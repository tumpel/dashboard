import type { Wording } from "../../api/wording";
import { ProblemCard } from "../../components/problem-block";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import type { PrebuildState } from "./model";
import { PrebuildStatusBadge } from "./status";

const CHOICE_HINT: Record<PrebuildState | "None", string> = {
  None: "This repository has no prebuild, so the session installs its dependencies itself.",
  Pending: "The first prebuild is still building, so the session installs its dependencies itself.",
  Active: "The session starts from the newest prebuild and skips the install when the key files match.",
  Inactive: "The prebuild is inactive, so the session installs its dependencies itself.",
  Failing: "The prebuild is failing, so a start with it is refused. Start without it to fix the cause.",
  Failed: "Builds stopped after too many failures, so a start with it is refused. Start without it to fix the cause.",
};

export const NoPrebuildChoice = ({
  state,
  checked,
  onChange,
}: {
  state: PrebuildState | "None";
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <div className="grid gap-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-medium">Prebuild</span>
      {state === "None" ? (
        <span className="text-muted-foreground">none</span>
      ) : (
        <>
          <PrebuildStatusBadge state={state} />
          <a href="#configuration" className="text-primary underline-offset-4 hover:underline">
            Open
          </a>
        </>
      )}
    </div>
    <label className="flex items-start gap-3">
      <Checkbox className="mt-0.5" checked={checked} onCheckedChange={onChange} />
      <span className="grid gap-0.5">
        <span className="font-medium">Start without prebuild</span>
        <span className="text-xs text-muted-foreground">
          {checked
            ? "The session starts on the plain base image and installs everything itself, on every box it ever boots."
            : CHOICE_HINT[state]}
        </span>
      </span>
    </label>
  </div>
);

export const PrebuildRefusal = ({ wording, pending }: { wording: Wording; pending: boolean }) => (
  <ProblemCard
    wording={wording}
    actions={
      <>
        <Button size="sm" disabled={pending}>
          {pending ? "Starting..." : "Start without prebuild"}
        </Button>
        <Button size="sm" variant="outline" render={<a href="#configuration" />}>
          Open prebuild
        </Button>
      </>
    }
  />
);
