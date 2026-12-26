import { Link } from "@tanstack/react-router";
import { PencilIcon } from "lucide-react";
import { useState } from "react";
import type { PrebuildStatusChoice } from "../../api/port";
import { ConfirmDialog, type ConfirmMutation } from "../../components/confirm-dialog";
import { Field } from "../../components/field";
import { PageHeader } from "../../components/page-header";
import { ProblemBlock } from "../../components/problem-block";
import { BranchLink, CommitLink, SecretSetLinks } from "../../components/references";
import { Button } from "../../components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Checkbox } from "../../components/ui/checkbox";
import { DescriptionList } from "../../components/ui/description-list";
import { Input } from "../../components/ui/input";
import { LogTail } from "../../components/ui/log-tail";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import { formatTime } from "../../fleet";
import {
  type ConfigurationEdit,
  isBroken,
  type Prebuild,
  type PrebuildConfiguration,
  type PrebuildFailure,
  type PrebuildStartedBy,
  repositoryName,
  withEdit,
} from "./model";
import { BuildSettingsFields, type SecretSetChoice } from "./onboarding-wizard";
import { BuildStateBadge, FailureSummary, KeyDigests, PrebuildStatusBadge, statusMeaning } from "./status";

const startedByText = (startedBy: PrebuildStartedBy): string => {
  if (startedBy.kind === "Onboarding") return "Onboarding";
  if (startedBy.kind === "Person") return "An Owner set Active";
  if (startedBy.kind === "Merge") return "A merge changed the key files";
  if (startedBy.kind === "BaseImageRelease") return `Tumpel release ${startedBy.releaseVersion}`;
  return "Unknown";
};

const OwnerOnly = ({ id, isOwner, children }: { id: string; isOwner: boolean; children: string }) =>
  isOwner ? null : (
    <p id={id} className="text-sm text-muted-foreground">
      {children}
    </p>
  );

export interface StatusControl {
  onSet: (status: PrebuildStatusChoice) => void;
  pending: PrebuildStatusChoice | null;
  error: Error | null;
}

const StatusCard = ({
  configuration,
  failureLimit,
  isOwner,
  control,
}: {
  configuration: PrebuildConfiguration;
  failureLimit: number;
  isOwner: boolean;
  control: StatusControl;
}) => {
  const { status } = configuration;
  const broken = isBroken(status);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Status <PrebuildStatusBadge state={status.state} />
        </CardTitle>
        <CardDescription>{statusMeaning(status.state)}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {isBroken(status) && <FailureSummary status={status} failureLimit={failureLimit} />}
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              variant={broken || status.state === "Inactive" ? "default" : "secondary"}
              disabled={!isOwner || control.pending !== null}
              aria-describedby={isOwner ? "prebuild-active-hint" : "prebuild-status-owner-only"}
              onClick={() => control.onSet("Active")}
            >
              {control.pending === "Active" ? "Setting Active..." : "Set Active"}
            </Button>
            <Button
              variant="secondary"
              disabled={!isOwner || status.state === "Inactive" || control.pending !== null}
              aria-describedby={isOwner ? "prebuild-inactive-hint" : "prebuild-status-owner-only"}
              onClick={() => control.onSet("Inactive")}
            >
              {control.pending === "Inactive" ? "Setting Inactive..." : "Set Inactive"}
            </Button>
          </div>
          {control.error !== null && <ProblemBlock error={control.error} />}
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

export interface BuildLog {
  lines: string[];
  sessionUrl: string | null;
  error: Error | null;
  onRetry: () => void;
}

const BuildCard = ({
  build,
  failure,
  log,
}: {
  build: Prebuild | null;
  failure: PrebuildFailure | null;
  log: BuildLog;
}) => (
  <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        Newest build {build !== null && <BuildStateBadge state={build.status.state} />}
      </CardTitle>
    </CardHeader>
    <CardContent className="grid gap-4">
      {build === null ? (
        <p className="text-sm text-muted-foreground">No build yet.</p>
      ) : (
        <>
          <DescriptionList
            items={[
              { label: "Started by", value: startedByText(build.startedBy) },
              { label: "Started", value: formatTime(Date.parse(build.startedAt)) },
              {
                label: "Commit",
                value: (
                  <span className="font-mono text-[13px]">
                    <BranchLink repository={build.repository} branch={build.branch} /> @{" "}
                    <CommitLink repository={build.repository} sha={build.headSha} />
                  </span>
                ),
              },
            ]}
          />
          <KeyDigests prebuildKey={build.key} />
          {failure !== null && (
            <div className="grid gap-1 text-sm">
              <h3 className="font-medium">
                {failure.phase === "Unrecognised" ? "Failed" : `Failed in the ${failure.phase.toLowerCase()} step`}
              </h3>
              <p className="wrap-anywhere">{failure.detail}</p>
              <p className="text-muted-foreground">{failure.fix}</p>
            </div>
          )}
          {log.error !== null && <ProblemBlock error={log.error} onRetry={log.onRetry} />}
          {(log.lines.length > 0 || log.sessionUrl !== null) && (
            <LogTail lines={log.lines} label="Build log, last lines" fullLogUrl={log.sessionUrl ?? undefined} />
          )}
        </>
      )}
    </CardContent>
  </Card>
);

const SettingsCard = ({
  tenantId,
  configuration,
  secretSets,
  isOwner,
  onEdit,
}: {
  tenantId: string;
  configuration: PrebuildConfiguration;
  secretSets: SecretSetChoice[];
  isOwner: boolean;
  onEdit: () => void;
}) => {
  const attached = secretSets.filter((set) => configuration.secretSetIds.includes(set.secretSetId));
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
        <DescriptionList
          items={[
            {
              label: "Build branch",
              value: (
                <span className="font-mono text-[13px]">
                  <BranchLink repository={configuration.repository} branch={configuration.branch} />
                </span>
              ),
            },
            {
              label: "Secret sets",
              value: attached.length === 0 ? "None" : <SecretSetLinks tenantId={tenantId} secretSets={attached} />,
            },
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

export interface EditControl {
  onOpen: () => void;
  onSave: (edit: ConfigurationEdit) => Promise<unknown>;
  pending: ConfigurationEdit[];
}

const EditForm = ({
  configuration,
  secretSets,
  control,
}: {
  configuration: PrebuildConfiguration;
  secretSets: SecretSetChoice[];
  control: EditControl;
}) => {
  const [branch, setBranch] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const shown = control.pending.reduce(withEdit, configuration);
  const save = (edit: ConfigurationEdit) => {
    setError(null);
    control.onSave(edit).catch(setError);
  };
  const commitBranch = () => {
    const text = branch?.trim() ?? "";
    if (text !== "" && text !== shown.branch) save({ kind: "Fields", patch: { branch: text } });
    setBranch(null);
  };
  return (
    <div className="grid gap-6 px-4 pb-4">
      <Field
        id="prebuild-edit-branch"
        label="Build branch"
        error={null}
        hint="Changing it checks the new branch and builds from it."
      >
        <Input
          id="prebuild-edit-branch"
          value={branch ?? shown.branch}
          onChange={(event) => setBranch(event.target.value)}
          onBlur={commitBranch}
        />
      </Field>
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-medium">Secret sets</legend>
        {secretSets.map((set) => (
          <label
            key={set.secretSetId}
            htmlFor={`prebuild-edit-secret-${set.secretSetId}`}
            className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
          >
            <Checkbox
              id={`prebuild-edit-secret-${set.secretSetId}`}
              checked={shown.secretSetIds.includes(set.secretSetId)}
              onCheckedChange={(attached) => save({ kind: "SecretSet", secretSetId: set.secretSetId, attached })}
            />
            <span className="wrap-anywhere">{set.name}</span>
          </label>
        ))}
      </fieldset>
      <BuildSettingsFields
        branch={shown.branch}
        automaticBuilds={shown.automaticBuilds}
        rebuildOnBaseImageChange={shown.rebuildOnBaseImageChange}
        onChange={(patch) => save({ kind: "Fields", patch })}
      />
      {error !== null && <ProblemBlock error={error} />}
    </div>
  );
};

const EditSheet = ({
  open,
  onOpenChange,
  configuration,
  secretSets,
  control,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  configuration: PrebuildConfiguration;
  secretSets: SecretSetChoice[];
  control: EditControl;
}) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent className="overflow-y-auto sm:max-w-md">
      <SheetHeader>
        <SheetTitle className="text-[17px] font-semibold">Builds</SheetTitle>
        <SheetDescription>Each change saves when you leave the field or flip the switch.</SheetDescription>
      </SheetHeader>
      <EditForm configuration={configuration} secretSets={secretSets} control={control} />
    </SheetContent>
  </Sheet>
);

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
  tenantId,
  configuration,
  build,
  failure,
  log,
  secretSets,
  failureLimit,
  isOwner,
  status,
  edit,
  offboard,
  initialPanel = null,
}: {
  tenantId: string;
  configuration: PrebuildConfiguration;
  build: Prebuild | null;
  failure: PrebuildFailure | null;
  log: BuildLog;
  secretSets: SecretSetChoice[];
  failureLimit: number;
  isOwner: boolean;
  status: StatusControl;
  edit: EditControl;
  offboard: ConfirmMutation & { onConfirm: () => void };
  initialPanel?: "edit" | "offboard" | null;
}) => {
  const [panel, setPanel] = useState(initialPanel);
  const repository = repositoryName(configuration.repository);
  return (
    <>
      <PageHeader
        crumb={
          <Link to="/t/$tenantId/prebuilds" params={{ tenantId }} className="hover:underline">
            Prebuilds /
          </Link>
        }
        title={repository}
      />
      <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
        <div className="grid content-start gap-4">
          <StatusCard configuration={configuration} failureLimit={failureLimit} isOwner={isOwner} control={status} />
          <SettingsCard
            tenantId={tenantId}
            configuration={configuration}
            secretSets={secretSets}
            isOwner={isOwner}
            onEdit={() => {
              edit.onOpen();
              setPanel("edit");
            }}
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
        control={edit}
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
        mutation={offboard}
        refusalActions={null}
        onConfirm={offboard.onConfirm}
      />
    </>
  );
};
