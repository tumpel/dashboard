import { ExternalLinkIcon, PencilIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ConfirmDialog } from "../../components/confirm-dialog";
import { Field } from "../../components/field";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Checkbox } from "../../components/ui/checkbox";
import { Input } from "../../components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import { formatTime } from "../../fleet";
import { type Prebuild, type PrebuildConfiguration, type PrebuildStartedBy, repositoryName } from "./model";
import { BuildSettingsFields, type SecretSetChoice } from "./onboarding-wizard";
import { BuildStateBadge, FailureSummary, KeyDigests, PrebuildStatusBadge, STATUS_MEANING } from "./status";

export interface BuildFailure {
  phase: "Dispatch" | "Build" | "Upload" | "Conversion";
  detail: string;
  fix: string;
}

const startedByText = (startedBy: PrebuildStartedBy): string => {
  if (startedBy.kind === "Onboarding") return "Onboarding";
  if (startedBy.kind === "Person") return "An Owner set Active";
  if (startedBy.kind === "Merge") return "A merge changed the key files";
  return `Tumpel release ${startedBy.releaseVersion}`;
};

const Rows = ({ rows }: { rows: { label: string; value: ReactNode }[] }) => (
  <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
    {rows.map((row) => (
      <div key={row.label} className="contents">
        <dt className="text-muted-foreground">{row.label}</dt>
        <dd className="min-w-0 wrap-anywhere">{row.value}</dd>
      </div>
    ))}
  </dl>
);

const OwnerOnly = ({ id, isOwner, children }: { id: string; isOwner: boolean; children: string }) =>
  isOwner ? null : (
    <p id={id} className="text-sm text-muted-foreground">
      {children}
    </p>
  );

const StatusCard = ({
  configuration,
  failureLimit,
  isOwner,
}: {
  configuration: PrebuildConfiguration;
  failureLimit: number;
  isOwner: boolean;
}) => {
  const { status } = configuration;
  const broken = status.state === "Failing" || status.state === "Failed";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Status <PrebuildStatusBadge state={status.state} />
        </CardTitle>
        <CardDescription>{STATUS_MEANING[status.state]}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {broken && <FailureSummary status={status} failureLimit={failureLimit} />}
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              variant={broken || status.state === "Inactive" ? "default" : "secondary"}
              disabled={!isOwner}
              aria-describedby={isOwner ? "prebuild-active-hint" : "prebuild-status-owner-only"}
            >
              Set Active
            </Button>
            <Button
              variant="secondary"
              disabled={!isOwner || status.state === "Inactive"}
              aria-describedby={isOwner ? "prebuild-inactive-hint" : "prebuild-status-owner-only"}
            >
              Set Inactive
            </Button>
          </div>
          {isOwner && (
            <ul className="grid gap-0.5 text-xs text-muted-foreground">
              <li id="prebuild-active-hint">
                Set Active builds the head of {configuration.branch} now and resets the failure count.
              </li>
              <li id="prebuild-inactive-hint">
                {status.state === "Inactive"
                  ? "The prebuild is inactive."
                  : "Set Inactive stops any running build. Sessions start on the plain base image."}
              </li>
            </ul>
          )}
          <OwnerOnly id="prebuild-status-owner-only" isOwner={isOwner}>
            Only an Owner changes the status.
          </OwnerOnly>
        </div>
      </CardContent>
    </Card>
  );
};

const LogTail = ({ lines }: { lines: string[] }) => (
  <pre
    tabIndex={0}
    aria-label="Build log, last lines"
    className="max-h-72 overflow-y-auto rounded-md bg-muted/60 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all"
  >
    {lines.join("\n")}
  </pre>
);

const BuildCard = ({
  build,
  failure,
  log,
}: {
  build: Prebuild | null;
  failure: BuildFailure | null;
  log: string[];
}) => (
  <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        Newest build {build !== null && <BuildStateBadge state={build.state} />}
      </CardTitle>
      {build !== null && (
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            render={<a href={build.logUrl} target="_blank" rel="noreferrer" aria-label="Open the full build log" />}
          >
            Full log <ExternalLinkIcon aria-hidden />
          </Button>
        </CardAction>
      )}
    </CardHeader>
    <CardContent className="grid gap-4">
      {build === null ? (
        <p className="text-sm text-muted-foreground">No build yet.</p>
      ) : (
        <>
          <Rows
            rows={[
              { label: "Started by", value: startedByText(build.startedBy) },
              { label: "Started", value: formatTime(Date.parse(build.startedAt)) },
              {
                label: "Commit",
                value: (
                  <span className="font-mono text-[13px]">
                    {build.branch} @ {build.headSha.slice(0, 7)}
                  </span>
                ),
              },
            ]}
          />
          <KeyDigests prebuildKey={build.key} />
          {failure !== null && (
            <div className="grid gap-1 text-sm">
              <h3 className="font-medium">Failed in the {failure.phase.toLowerCase()} step</h3>
              <p className="wrap-anywhere">{failure.detail}</p>
              <p className="text-muted-foreground">{failure.fix}</p>
            </div>
          )}
          {log.length > 0 && <LogTail lines={log} />}
        </>
      )}
    </CardContent>
  </Card>
);

const SettingsCard = ({
  configuration,
  secretSets,
  isOwner,
  onEdit,
}: {
  configuration: PrebuildConfiguration;
  secretSets: SecretSetChoice[];
  isOwner: boolean;
  onEdit: () => void;
}) => {
  const names = secretSets.filter((set) => configuration.secretSetIds.includes(set.secretSetId)).map((set) => set.name);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Builds</CardTitle>
        <CardAction>
          <Button
            variant="secondary"
            size="sm"
            disabled={!isOwner}
            aria-describedby={isOwner ? undefined : "prebuild-settings-owner-only"}
            onClick={onEdit}
          >
            <PencilIcon aria-hidden /> Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Rows
          rows={[
            { label: "Build branch", value: <span className="font-mono text-[13px]">{configuration.branch}</span> },
            { label: "Secret sets", value: names.length === 0 ? "None" : names.join(", ") },
            { label: "Build on merge", value: configuration.automaticBuilds ? "On" : "Off" },
            { label: "Rebuild on a new base image", value: configuration.rebuildOnBaseImageChange ? "On" : "Off" },
            { label: "Onboarded", value: formatTime(Date.parse(configuration.onboardedAt)) },
          ]}
        />
        <OwnerOnly id="prebuild-settings-owner-only" isOwner={isOwner}>
          Only an Owner changes how this repository builds.
        </OwnerOnly>
      </CardContent>
    </Card>
  );
};

const EditSheet = ({
  open,
  onOpenChange,
  configuration,
  secretSets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  configuration: PrebuildConfiguration;
  secretSets: SecretSetChoice[];
}) => {
  const [draft, setDraft] = useState(configuration);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="text-[17px] font-semibold">Builds</SheetTitle>
          <SheetDescription>Each change saves when you leave the field or flip the switch.</SheetDescription>
        </SheetHeader>
        <div className="grid gap-6 px-4 pb-4">
          <Field
            id="prebuild-edit-branch"
            label="Build branch"
            error={null}
            hint="Changing it checks the new branch and builds from it."
          >
            <Input
              id="prebuild-edit-branch"
              value={draft.branch}
              onChange={(event) => setDraft({ ...draft, branch: event.target.value })}
            />
          </Field>
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-medium">Secret sets</legend>
            {secretSets.map((set) => (
              <label
                key={set.secretSetId}
                className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
              >
                <Checkbox
                  checked={draft.secretSetIds.includes(set.secretSetId)}
                  onCheckedChange={(checked) =>
                    setDraft({
                      ...draft,
                      secretSetIds: checked
                        ? [...draft.secretSetIds, set.secretSetId]
                        : draft.secretSetIds.filter((id) => id !== set.secretSetId),
                    })
                  }
                />
                <span className="wrap-anywhere">{set.name}</span>
              </label>
            ))}
          </fieldset>
          <BuildSettingsFields
            branch={draft.branch}
            automaticBuilds={draft.automaticBuilds}
            rebuildOnBaseImageChange={draft.rebuildOnBaseImageChange}
            onChange={(change) => setDraft({ ...draft, ...change })}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
};

const OffboardCard = ({
  repository,
  isOwner,
  onOffboard,
}: {
  repository: string;
  isOwner: boolean;
  onOffboard: () => void;
}) => (
  <Card>
    <CardHeader>
      <CardTitle>Offboard</CardTitle>
      <CardDescription>
        Stops any running build and deletes this configuration and every prebuild of {repository}. Sessions start on the
        plain base image.
      </CardDescription>
    </CardHeader>
    <CardContent className="grid gap-2">
      <div>
        <Button
          variant="destructive"
          disabled={!isOwner}
          aria-describedby={isOwner ? undefined : "prebuild-offboard-owner-only"}
          onClick={onOffboard}
        >
          Offboard
        </Button>
      </div>
      <OwnerOnly id="prebuild-offboard-owner-only" isOwner={isOwner}>
        Only an Owner offboards a repository.
      </OwnerOnly>
    </CardContent>
  </Card>
);

export const ConfigurationPage = ({
  configuration,
  build,
  failure,
  log,
  secretSets,
  failureLimit,
  isOwner,
  initialPanel = null,
}: {
  configuration: PrebuildConfiguration;
  build: Prebuild | null;
  failure: BuildFailure | null;
  log: string[];
  secretSets: SecretSetChoice[];
  failureLimit: number;
  isOwner: boolean;
  initialPanel?: "edit" | "offboard" | null;
}) => {
  const [panel, setPanel] = useState(initialPanel);
  const repository = repositoryName(configuration.repository);
  return (
    <>
      <PageHeader
        crumb={
          <a href="#prebuilds" className="hover:underline">
            Prebuilds /
          </a>
        }
        title={repository}
      />
      <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
        <div className="grid content-start gap-4">
          <StatusCard configuration={configuration} failureLimit={failureLimit} isOwner={isOwner} />
          <SettingsCard
            configuration={configuration}
            secretSets={secretSets}
            isOwner={isOwner}
            onEdit={() => setPanel("edit")}
          />
        </div>
        <div className="grid content-start gap-4">
          <BuildCard build={build} failure={failure} log={log} />
          <OffboardCard repository={repository} isOwner={isOwner} onOffboard={() => setPanel("offboard")} />
        </div>
      </div>
      <EditSheet
        open={panel === "edit"}
        onOpenChange={(open) => setPanel(open ? "edit" : null)}
        configuration={configuration}
        secretSets={secretSets}
      />
      <ConfirmDialog
        open={panel === "offboard"}
        onClose={() => setPanel(null)}
        title={`Offboard ${repository}?`}
        description={
          <p>
            Tumpel stops any running build and deletes every prebuild of {repository}. New sessions install their
            dependencies from scratch until you onboard it again.
          </p>
        }
        cancelLabel="Keep it"
        confirmLabel="Offboard"
        pendingLabel="Offboarding..."
        destructive
        confirmDisabled={false}
        requireName={repository}
        mutation={null}
        refusalActions={null}
        onConfirm={() => setPanel(null)}
      />
    </>
  );
};
