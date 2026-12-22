import { Link } from "@tanstack/react-router";
import { CircleAlertIcon, CircleCheckIcon, ExternalLinkIcon, XIcon } from "lucide-react";
import { useState } from "react";
import type { Wording } from "../../api/wording";
import { Field } from "../../components/field";
import { ProblemBlock, ProblemCard } from "../../components/problem-block";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { DescriptionList } from "../../components/ui/description-list";
import { Input } from "../../components/ui/input";
import { NativeSelect } from "../../components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import { Skeleton } from "../../components/ui/skeleton";
import { Switch } from "../../components/ui/switch";
import { cn } from "../../lib";
import type { PrebuildPreview, PrebuildTemplatePullRequest } from "./model";

export interface TemplateChoice {
  prebuildTemplateId: string;
  prebuildTemplateVersion: number;
  label: string;
}

export type BranchCheck =
  | { kind: "Checking" }
  | { kind: "Ready"; preview: PrebuildPreview }
  | { kind: "Invalid"; preview: PrebuildPreview }
  | {
      kind: "Missing";
      missing: "Devcontainer" | "CacheKey";
      findings: PrebuildPreview["findings"];
      templates: TemplateChoice[];
      pullRequest: PrebuildTemplatePullRequest | null;
    }
  | { kind: "Blocked"; wording: Wording };

export interface PullRequestControl {
  onOpen: (template: TemplateChoice) => void;
  onCheckAgain: () => void;
  pending: boolean;
  error: Error | null;
}

export interface SecretSetChoice {
  secretSetId: string;
  name: string;
  members: number;
}

export interface OnboardingDraft {
  repository: string;
  branch: string | null;
  secretSetIds: string[];
  automaticBuilds: boolean;
  rebuildOnBaseImageChange: boolean;
}

const STEPS = [
  { title: "Repository", description: "The repository and the branch builds come from." },
  { title: "Check", description: "Tumpel reads the devcontainer config on that branch." },
  { title: "Secret sets", description: "What every build of this repository gets.", optional: true },
  { title: "Builds", description: "When Tumpel builds a new prebuild." },
  { title: "Review", description: "Check every choice, then onboard." },
] as const;

const StepList = ({ step, invalid, onGo }: { step: number; invalid: Set<number>; onGo: (index: number) => void }) => (
  <ol className="grid gap-1">
    {STEPS.map((item, index) => (
      <li key={item.title}>
        <button
          type="button"
          onClick={() => onGo(index)}
          aria-current={index === step ? "step" : undefined}
          className={cn(
            "grid w-full grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted",
            index === step && "bg-muted",
          )}
        >
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-full text-xs font-semibold",
              index === step ? "bg-primary text-primary-foreground" : "bg-secondary",
            )}
          >
            {invalid.has(index) ? (
              <CircleAlertIcon className="size-4 text-destructive" aria-label="Needs attention" />
            ) : (
              index + 1
            )}
          </span>
          <span className="font-medium">
            {item.title}
            {"optional" in item && <span className="ml-1 text-xs font-normal text-muted-foreground">Optional</span>}
          </span>
          <span className="col-start-2 text-xs text-muted-foreground">{item.description}</span>
        </button>
      </li>
    ))}
  </ol>
);

const FindingList = ({ findings }: { findings: PrebuildPreview["findings"] }) => (
  <div className="grid gap-2 rounded-lg bg-[color-mix(in_srgb,var(--fabric-warn)_12%,transparent)] p-3">
    <h3 className="text-sm font-medium">
      {findings.length === 1 ? "One thing to fix" : `${findings.length} things to fix`}
    </h3>
    <ul className="grid gap-2 text-sm">
      {findings.map((finding) => (
        <li key={`${finding.code}-${finding.field}`} className="wrap-anywhere">
          <span className="font-mono text-[13px]">{finding.field}</span>: {finding.detail}{" "}
          <span className="text-muted-foreground">{finding.fix}</span>
        </li>
      ))}
    </ul>
    <p className="text-xs text-muted-foreground">Onboarding waits for this. Fix it on the branch, then check again.</p>
  </div>
);

const PreviewResult = ({ preview, onCheckAgain }: { preview: PrebuildPreview; onCheckAgain: () => void }) => (
  <div className="grid gap-4">
    <div className="grid gap-1">
      <h3 className="text-sm font-medium">Key files</h3>
      <p className="text-xs text-muted-foreground">
        A session skips the install when these files match the prebuild's.
      </p>
      <ul className="grid gap-0.5 font-mono text-[13px]">
        {preview.keyFiles.map((file) => (
          <li key={file} className="wrap-anywhere">
            {file}
          </li>
        ))}
      </ul>
    </div>
    <div className="grid gap-1">
      <h3 className="text-sm font-medium">Setup commands</h3>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
        {preview.commands.map((command) => (
          <div key={`${command.lifecycle}-${command.label}`} className="contents">
            <dt className="text-muted-foreground">{command.label}</dt>
            <dd className="min-w-0 font-mono text-[13px] wrap-anywhere">{command.argv.join(" ")}</dd>
          </div>
        ))}
      </dl>
    </div>
    {preview.findings.length === 0 ? (
      <p className="flex items-center gap-2 text-sm">
        <CircleCheckIcon className="size-4 text-[var(--fabric-good)]" aria-hidden /> The branch can build.
      </p>
    ) : (
      <>
        <FindingList findings={preview.findings} />
        <div>
          <Button size="sm" variant="outline" onClick={onCheckAgain}>
            Check again
          </Button>
        </div>
      </>
    )}
  </div>
);

const PULL_REQUEST_TEXT: Record<PrebuildTemplatePullRequest["state"], string> = {
  Open: "is open. Merge it on GitHub, then check again.",
  Merged: "is merged. If the check still does not pass, open a new pull request.",
  Closed: "was closed without merging. Open a new pull request to replace it.",
  Unrecognised: "is in a state this dashboard does not recognise. Reload the page; an update likely fixes it.",
};

const MissingConfig = ({
  check,
  repository,
  branch,
  control,
}: {
  check: Extract<BranchCheck, { kind: "Missing" }>;
  repository: string;
  branch: string;
  control: PullRequestControl;
}) => {
  const [templateIndex, setTemplateIndex] = useState(0);
  const template = check.templates[templateIndex];
  const { pullRequest } = check;
  const opensPullRequest = pullRequest === null || pullRequest.state === "Merged" || pullRequest.state === "Closed";
  return (
    <div className="grid gap-4">
      <p className="text-sm">
        {check.missing === "Devcontainer"
          ? `${branch} has no devcontainer config, so Tumpel does not know how to install ${repository}.`
          : `The devcontainer config on ${branch} matches no cache key files, so Tumpel cannot tell when a prebuild is out of date.`}
      </p>
      {check.findings.length > 0 && <FindingList findings={check.findings} />}
      {pullRequest !== null && (
        <div className="grid gap-2 rounded-lg bg-muted/50 p-3 text-sm">
          <p>
            Pull request{" "}
            <a
              href={pullRequest.url}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-primary hover:underline"
            >
              #{pullRequest.pullRequestNumber} <ExternalLinkIcon className="inline size-3.5" aria-hidden />
            </a>{" "}
            {PULL_REQUEST_TEXT[pullRequest.state]}
          </p>
          <div>
            <Button size="sm" variant="outline" onClick={control.onCheckAgain}>
              Check again
            </Button>
          </div>
        </div>
      )}
      {opensPullRequest && (
        <>
          <Field
            id="prebuild-template"
            label="Template"
            error={null}
            hint={
              check.missing === "Devcontainer"
                ? `Tumpel opens a pull request on ${branch} that adds it.`
                : `Tumpel opens a pull request on ${branch} that replaces the config with it.`
            }
          >
            <NativeSelect
              id="prebuild-template"
              value={String(templateIndex)}
              onChange={(event) => setTemplateIndex(Number(event.target.value))}
            >
              {check.templates.map((choice, index) => (
                <option key={`${choice.prebuildTemplateId}@${choice.prebuildTemplateVersion}`} value={String(index)}>
                  {choice.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={template === undefined || control.pending}
              onClick={() => template !== undefined && control.onOpen(template)}
            >
              {control.pending ? "Opening..." : "Open pull request"}
            </Button>
            {pullRequest === null && (
              <Button variant="outline" onClick={control.onCheckAgain}>
                Check again
              </Button>
            )}
          </div>
          {control.error !== null && <ProblemBlock error={control.error} />}
        </>
      )}
    </div>
  );
};

const CheckStep = ({
  check,
  repository,
  branch,
  control,
}: {
  check: BranchCheck;
  repository: string;
  branch: string;
  control: PullRequestControl;
}) => {
  if (check.kind === "Checking") {
    return (
      <div aria-busy className="grid gap-2">
        <p className="text-sm text-muted-foreground">Reading the devcontainer config on {branch}</p>
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (check.kind === "Ready" || check.kind === "Invalid") {
    return <PreviewResult preview={check.preview} onCheckAgain={control.onCheckAgain} />;
  }
  if (check.kind === "Missing") {
    return <MissingConfig check={check} repository={repository} branch={branch} control={control} />;
  }
  return <ProblemCard wording={check.wording} onRetry={control.onCheckAgain} retryLabel="Check again" />;
};

const SecretSetsStep = ({
  secretSets,
  chosen,
  maxSecretSets,
  onToggle,
}: {
  secretSets: SecretSetChoice[];
  chosen: string[];
  maxSecretSets: number;
  onToggle: (secretSetId: string) => void;
}) => (
  <fieldset className="grid gap-2">
    <legend className="mb-2 text-sm text-muted-foreground">
      Builds run the setup commands with these secrets, for example a token for a private package registry. Up to{" "}
      {maxSecretSets}.
    </legend>
    {secretSets.map((set) => (
      <label
        key={set.secretSetId}
        htmlFor={`prebuild-secret-${set.secretSetId}`}
        className="flex items-start gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted"
      >
        <Checkbox
          id={`prebuild-secret-${set.secretSetId}`}
          className="mt-0.5"
          checked={chosen.includes(set.secretSetId)}
          onCheckedChange={() => onToggle(set.secretSetId)}
        />
        <span className="grid">
          <span className="font-medium wrap-anywhere">{set.name}</span>
          <span className="text-xs text-muted-foreground">
            {set.members === 1 ? "1 secret" : `${set.members} secrets`}
          </span>
        </span>
      </label>
    ))}
  </fieldset>
);

export const BuildSwitch = ({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <div className="flex items-start justify-between gap-4">
    <div className="grid gap-0.5 text-sm">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
    <Switch id={id} checked={checked} onCheckedChange={onChange} />
  </div>
);

export const BuildSettingsFields = ({
  branch,
  automaticBuilds,
  rebuildOnBaseImageChange,
  onChange,
}: {
  branch: string;
  automaticBuilds: boolean;
  rebuildOnBaseImageChange: boolean;
  onChange: (change: { automaticBuilds?: boolean; rebuildOnBaseImageChange?: boolean }) => void;
}) => (
  <div className="grid gap-5">
    <BuildSwitch
      id="prebuild-automatic"
      label={`Build on merge to ${branch}`}
      hint="A merge that changes the key files builds a new prebuild. Off, an Owner builds by setting Active."
      checked={automaticBuilds}
      onChange={(checked) => onChange({ automaticBuilds: checked })}
    />
    <BuildSwitch
      id="prebuild-rebuild"
      label="Rebuild on a new base image"
      hint="Each Tumpel release with a new base image builds a new prebuild on it. Off, sessions keep the prebuild on its older image."
      checked={rebuildOnBaseImageChange}
      onChange={(checked) => onChange({ rebuildOnBaseImageChange: checked })}
    />
  </div>
);

export const OnboardingWizard = ({
  tenantId,
  initialStep,
  initialDraft,
  defaultBranchOf,
  check,
  secretSets,
  maxSecretSets,
  refusal,
  pullRequest,
  onboarding,
  onCheck,
  onOnboard,
  onExit,
}: {
  tenantId: string;
  initialStep: number;
  initialDraft: OnboardingDraft;
  defaultBranchOf: (repository: string) => string;
  check: BranchCheck;
  secretSets: SecretSetChoice[];
  maxSecretSets: number;
  refusal: Wording | null;
  pullRequest: PullRequestControl;
  onboarding: boolean;
  onCheck: (repository: string, branch: string) => void;
  onOnboard: (draft: OnboardingDraft & { branch: string }) => void;
  onExit: () => void;
}) => {
  const [step, setStep] = useState(initialStep);
  const [draft, setDraft] = useState(initialDraft);
  const branch = draft.branch ?? defaultBranchOf(draft.repository);
  const [stepsOpen, setStepsOpen] = useState(false);
  const checkPassed = check.kind === "Ready";
  const invalid = new Set(checkPassed || step < 1 ? [] : [1]);
  const current = STEPS[step] ?? STEPS[0];
  const go = (index: number) => {
    if (index >= 1) onCheck(draft.repository.trim(), branch.trim());
    setStep(index);
    setStepsOpen(false);
  };
  const toggle = (secretSetId: string) =>
    setDraft({
      ...draft,
      secretSetIds: draft.secretSetIds.includes(secretSetId)
        ? draft.secretSetIds.filter((id) => id !== secretSetId)
        : [...draft.secretSetIds, secretSetId],
    });
  const names = secretSets.filter((set) => draft.secretSetIds.includes(set.secretSetId)).map((set) => set.name);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center gap-3 py-1">
        <span className="text-sm text-muted-foreground">Onboard a repository</span>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onExit}>
          <XIcon aria-hidden /> Exit
        </Button>
      </header>
      <div className="grid flex-1 gap-6 pt-4 md:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Steps" className="max-md:hidden">
          <StepList step={step} invalid={invalid} onGo={go} />
        </nav>
        <main className="grid max-w-2xl content-start gap-5">
          <button
            type="button"
            className="justify-self-start text-sm text-muted-foreground underline-offset-4 hover:underline md:hidden"
            onClick={() => setStepsOpen(true)}
          >
            Step {step + 1} of {STEPS.length}
          </button>
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold tracking-tight">{current.title}</h1>
            <p className="text-sm text-muted-foreground">{current.description}</p>
          </div>
          {step === 0 && (
            <div className="grid gap-4">
              <Field
                id="prebuild-repository"
                label="Repository"
                error={null}
                hint="A repository the GitHub App covers."
              >
                <Input
                  id="prebuild-repository"
                  value={draft.repository}
                  onChange={(event) => setDraft({ ...draft, repository: event.target.value })}
                />
              </Field>
              <Field
                id="prebuild-branch"
                label="Build branch"
                error={null}
                hint="The repository's default branch. Sessions on any branch use its prebuild."
              >
                <Input
                  id="prebuild-branch"
                  value={branch}
                  onChange={(event) => setDraft({ ...draft, branch: event.target.value })}
                />
              </Field>
            </div>
          )}
          {step === 1 && (
            <CheckStep check={check} repository={draft.repository} branch={branch} control={pullRequest} />
          )}
          {step === 2 && (
            <SecretSetsStep
              secretSets={secretSets}
              chosen={draft.secretSetIds}
              maxSecretSets={maxSecretSets}
              onToggle={toggle}
            />
          )}
          {step === 3 && (
            <BuildSettingsFields
              branch={branch}
              automaticBuilds={draft.automaticBuilds}
              rebuildOnBaseImageChange={draft.rebuildOnBaseImageChange}
              onChange={(change) => setDraft({ ...draft, ...change })}
            />
          )}
          {step === 4 && (
            <div className="grid gap-4">
              <DescriptionList
                items={[
                  { label: "Repository", value: draft.repository },
                  { label: "Build branch", value: <span className="font-mono text-[13px]">{branch}</span> },
                  { label: "Check", value: checkPassed ? "The branch can build" : "Not passed yet" },
                  { label: "Secret sets", value: names.length === 0 ? "None" : names.join(", ") },
                  { label: "Build on merge", value: draft.automaticBuilds ? "On" : "Off" },
                  { label: "Rebuild on a new base image", value: draft.rebuildOnBaseImageChange ? "On" : "Off" },
                ]}
              />
              <p className="text-sm text-muted-foreground">
                Onboarding starts the first build at once. Sessions start from it when it is done.
              </p>
              {refusal !== null && (
                <ProblemCard
                  wording={refusal}
                  actions={
                    <Button
                      size="sm"
                      variant="outline"
                      render={<Link to="/t/$tenantId/prebuilds" params={{ tenantId }} />}
                    >
                      Open prebuilds
                    </Button>
                  }
                />
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {step > 0 && (
              <Button variant="outline" className="max-sm:h-12 max-sm:flex-1" onClick={() => go(step - 1)}>
                Back
              </Button>
            )}
            {step < STEPS.length - 1 && (
              <Button className="max-sm:h-12 max-sm:flex-1" onClick={() => go(step + 1)}>
                Next
              </Button>
            )}
            {step === STEPS.length - 1 && (
              <Button
                className="max-sm:h-12 max-sm:flex-1"
                disabled={!checkPassed || onboarding}
                aria-describedby={checkPassed ? undefined : "prebuild-onboard-blocked"}
                onClick={() => onOnboard({ ...draft, branch })}
              >
                {onboarding ? "Onboarding..." : "Onboard"}
              </Button>
            )}
          </div>
          {step === STEPS.length - 1 && !checkPassed && (
            <p id="prebuild-onboard-blocked" className="text-sm text-muted-foreground">
              Onboard waits until the check passes. Go to Check to fix the branch.
            </p>
          )}
        </main>
      </div>
      <Sheet open={stepsOpen} onOpenChange={setStepsOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>Steps</SheetTitle>
          </SheetHeader>
          <StepList step={step} invalid={invalid} onGo={go} />
        </SheetContent>
      </Sheet>
    </div>
  );
};
