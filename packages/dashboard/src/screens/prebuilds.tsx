import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import type {
  PrebuildConfiguration,
  PrebuildConfigurationCreate,
  PrebuildConfigurationPatch,
  PrebuildStatusChoice,
  SecretSet,
} from "../api/port";
import { failureOf, problemCode } from "../api/port";
import { type Wording, wordingOf } from "../api/wording";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import {
  prebuildKeys,
  useBuildLog,
  useNewestPrebuild,
  useNewestPrebuilds,
  usePrebuildConfiguration,
  usePrebuildConfigurations,
  usePrebuildFailure,
  usePrebuildPreview,
  usePrebuildSettings,
  usePrebuildTemplates,
  useTemplatePullRequest,
} from "../prebuild-queries";
import { useOwner, useSecretSets } from "../queries";
import { ConfigurationList } from "./prebuild/configuration-list";
import { ConfigurationPage } from "./prebuild/configuration-page";
import { logSessionId } from "./prebuild/model";
import { type BranchCheck, OnboardingWizard, type SecretSetChoice } from "./prebuild/onboarding-wizard";

const MISSING_CODES: Record<string, "Devcontainer" | "CacheKey"> = {
  DevcontainerMissing: "Devcontainer",
  CacheKeyMissing: "CacheKey",
};

const choicesOf = (secretSets: SecretSet[] | undefined): SecretSetChoice[] =>
  (secretSets ?? []).map((set) => ({ secretSetId: set.secretSetId, name: set.name, members: set.keys.length }));

export const PrebuildsScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/prebuilds" });
  const isOwner = useOwner(tenantId);
  const configurations = usePrebuildConfigurations(tenantId);
  const newest = useNewestPrebuilds(tenantId, configurations.data?.map((item) => item.repository) ?? []);
  if (configurations.isError) {
    return <ProblemBlock error={configurations.error} onRetry={() => void configurations.refetch()} />;
  }
  const rows =
    configurations.data?.map((configuration, index) => ({
      tenantId,
      configuration,
      newestBuildAt: newest[index]?.data?.startedAt ?? null,
    })) ?? null;
  return <ConfigurationList tenantId={tenantId} rows={rows} isOwner={isOwner} />;
};

const ConfigurationView = ({ tenantId, configuration }: { tenantId: string; configuration: PrebuildConfiguration }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isOwner = useOwner(tenantId);
  const settings = usePrebuildSettings(tenantId);
  const secretSets = useSecretSets(tenantId);
  const newest = useNewestPrebuild(tenantId, configuration.repository);
  const build = newest.data ?? null;
  const failure = usePrebuildFailure(tenantId, build);
  const sessionId = build === null ? null : logSessionId(build.logUrl);
  const log = useBuildLog(tenantId, sessionId, build);
  const stored = (saved: PrebuildConfiguration) => {
    queryClient.setQueryData(prebuildKeys.configuration(tenantId, saved.prebuildConfigurationId), saved);
    void queryClient.invalidateQueries({ queryKey: prebuildKeys.all(tenantId) });
  };
  const setStatus = useMutation({
    mutationFn: (status: PrebuildStatusChoice) =>
      api.setPrebuildConfigurationStatus(configuration.prebuildConfigurationId, status),
    onSuccess: stored,
  });
  const edit = useMutation({
    scope: { id: prebuildKeys.configuration(tenantId, configuration.prebuildConfigurationId).join("/") },
    mutationFn: (patch: PrebuildConfigurationPatch) =>
      api.updatePrebuildConfiguration(configuration.prebuildConfigurationId, patch),
    onSuccess: stored,
  });
  const offboard = useMutation({
    mutationFn: () => api.deletePrebuildConfiguration(configuration.prebuildConfigurationId),
    onSuccess: () => {
      queryClient.removeQueries({
        queryKey: prebuildKeys.configuration(tenantId, configuration.prebuildConfigurationId),
      });
      void queryClient.invalidateQueries({ queryKey: prebuildKeys.all(tenantId) });
      void navigate({ to: "/t/$tenantId/prebuilds", params: { tenantId } });
    },
  });
  if (settings.isError) return <ProblemBlock error={settings.error} onRetry={() => void settings.refetch()} />;
  if (newest.isError) return <ProblemBlock error={newest.error} onRetry={() => void newest.refetch()} />;
  if (settings.isPending || newest.isPending) return <Skeleton aria-busy className="h-96 w-full max-w-5xl" />;
  return (
    <ConfigurationPage
      tenantId={tenantId}
      configuration={configuration}
      build={build}
      failure={failure.data ?? null}
      log={log.data ?? []}
      logUrl={sessionId === null ? null : `/t/${tenantId}/sessions/${sessionId}`}
      secretSets={choicesOf(secretSets.data)}
      failureLimit={settings.data.failureLimit}
      isOwner={isOwner}
      status={{
        onSet: (status) => setStatus.mutate(status),
        pending: setStatus.isPending ? (setStatus.variables ?? null) : null,
        error: setStatus.error,
      }}
      edit={{ onSave: (patch) => edit.mutate(patch), error: edit.error }}
      offboard={{
        isPending: offboard.isPending,
        error: offboard.error,
        reset: offboard.reset,
        onConfirm: () => offboard.mutate(),
      }}
    />
  );
};

export const PrebuildConfigurationScreen = () => {
  const { tenantId, prebuildConfigurationId } = useParams({ from: "/t/$tenantId/prebuilds/$prebuildConfigurationId" });
  const configuration = usePrebuildConfiguration(tenantId, prebuildConfigurationId);
  if (configuration.isError) {
    return <ProblemBlock error={configuration.error} onRetry={() => void configuration.refetch()} />;
  }
  if (configuration.isPending) return <Skeleton aria-busy className="h-96 w-full max-w-5xl" />;
  return <ConfigurationView tenantId={tenantId} configuration={configuration.data} />;
};

interface CheckTarget {
  repository: string;
  branch: string;
}

const useBranchCheck = (tenantId: string, target: CheckTarget | null): { check: BranchCheck; recheck: () => void } => {
  const repository = target?.repository ?? "";
  const branch = target?.branch ?? "";
  const preview = usePrebuildPreview(tenantId, repository, branch, target !== null);
  const missing = preview.isError ? (MISSING_CODES[problemCode(preview.error) ?? ""] ?? null) : null;
  const templates = usePrebuildTemplates(tenantId, missing !== null);
  const pullRequest = useTemplatePullRequest(tenantId, repository, branch, missing !== null);
  const recheck = () => {
    void preview.refetch();
    if (missing !== null) void pullRequest.refetch();
  };
  if (preview.isSuccess) return { check: { kind: "Ready", preview: preview.data }, recheck };
  if (preview.isError && missing === null) {
    return { check: { kind: "Blocked", wording: wordingOf(failureOf(preview.error)) }, recheck };
  }
  if (missing === null || templates.isPending || pullRequest.isPending) return { check: { kind: "Checking" }, recheck };
  if (templates.isError) return { check: { kind: "Blocked", wording: wordingOf(failureOf(templates.error)) }, recheck };
  if (pullRequest.isError) {
    return { check: { kind: "Blocked", wording: wordingOf(failureOf(pullRequest.error)) }, recheck };
  }
  return {
    check: {
      kind: "Missing",
      missing,
      templates: templates.data.flatMap((template) =>
        template.versions.slice(-1).map((version) => ({
          prebuildTemplateId: template.prebuildTemplateId,
          prebuildTemplateVersion: version.prebuildTemplateVersion,
          label: version.summary,
        })),
      ),
      pullRequest: pullRequest.data,
    },
    recheck,
  };
};

export const OnboardPrebuildScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/prebuilds/new" });
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const settings = usePrebuildSettings(tenantId);
  const secretSets = useSecretSets(tenantId);
  const [target, setTarget] = useState<CheckTarget | null>(null);
  const { check, recheck } = useBranchCheck(tenantId, target);
  const openPullRequest = useMutation({
    mutationFn: (template: { prebuildTemplateId: string; prebuildTemplateVersion: number }) =>
      api.openPrebuildTemplatePullRequest({
        repository: target?.repository ?? "",
        branch: target?.branch,
        prebuildTemplateId: template.prebuildTemplateId,
        prebuildTemplateVersion: template.prebuildTemplateVersion,
        replace: false,
      }),
    onSuccess: (opened) => {
      queryClient.setQueryData(
        prebuildKeys.templatePullRequest(tenantId, target?.repository ?? "", target?.branch ?? ""),
        opened,
      );
    },
  });
  const onboard = useMutation({
    mutationFn: (body: PrebuildConfigurationCreate) => api.createPrebuildConfiguration(body),
    onSuccess: (created) => {
      queryClient.setQueryData(prebuildKeys.configuration(tenantId, created.prebuildConfigurationId), created);
      void queryClient.invalidateQueries({ queryKey: prebuildKeys.all(tenantId) });
      void navigate({
        to: "/t/$tenantId/prebuilds/$prebuildConfigurationId",
        params: { tenantId, prebuildConfigurationId: created.prebuildConfigurationId },
      });
    },
  });
  if (settings.isError) return <ProblemBlock error={settings.error} onRetry={() => void settings.refetch()} />;
  if (settings.isPending) return <Skeleton aria-busy className="h-96 w-full max-w-5xl" />;
  const refusal: Wording | null = onboard.isError ? wordingOf(failureOf(onboard.error)) : null;
  return (
    <OnboardingWizard
      tenantId={tenantId}
      initialStep={0}
      initialDraft={{
        repository: "",
        branch: "",
        secretSetIds: [],
        automaticBuilds: true,
        rebuildOnBaseImageChange: true,
      }}
      check={check}
      secretSets={choicesOf(secretSets.data)}
      maxSecretSets={settings.data.maxSecretSets}
      refusal={refusal}
      pullRequest={{
        onOpen: (template) => openPullRequest.mutate(template),
        onCheckAgain: recheck,
        pending: openPullRequest.isPending,
        error: openPullRequest.error,
      }}
      onboarding={onboard.isPending}
      onCheck={(repository, branch) => {
        if (target?.repository !== repository || target.branch !== branch) setTarget({ repository, branch });
      }}
      onOnboard={(draft) =>
        onboard.mutate({
          repository: draft.repository.trim(),
          branch: draft.branch.trim() === "" ? undefined : draft.branch.trim(),
          secretSetIds: draft.secretSetIds,
          automaticBuilds: draft.automaticBuilds,
          rebuildOnBaseImageChange: draft.rebuildOnBaseImageChange,
        })
      }
      onExit={() => void navigate({ to: "/t/$tenantId/prebuilds", params: { tenantId } })}
    />
  );
};
