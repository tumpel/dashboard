import { type UseQueryResult, useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import type {
  PrebuildConfiguration,
  PrebuildConfigurationCreate,
  PrebuildPreview,
  PrebuildStatusChoice,
  SecretSet,
} from "../api/port";
import { failureOf, problemCode } from "../api/port";
import { type Wording, wordingOf } from "../api/wording";
import { ProblemBlock } from "../components/problem-block";
import { useRepositoryListing } from "../components/repository-picker";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { useListPage, useListSearch } from "../list-search";
import {
  prebuildKeys,
  useBuildLog,
  useNewestPrebuild,
  useNewestPrebuilds,
  usePrebuildConfiguration,
  usePrebuildFailure,
  usePrebuildPreview,
  usePrebuildSettings,
  usePrebuildTemplates,
  useTemplatePullRequest,
} from "../prebuild-queries";
import { useOwner, useSecretSets } from "../queries";
import { repositoryChoiceOf, typedPathOf } from "../repository-picker";
import { CONFIGURATION_SORTS, ConfigurationList } from "./prebuild/configuration-list";
import { ConfigurationPage } from "./prebuild/configuration-page";
import { type ConfigurationEdit, logSessionId } from "./prebuild/model";
import {
  type BranchCheck,
  OnboardingWizard,
  type SecretSetChoice,
  type TemplateChoice,
} from "./prebuild/onboarding-wizard";

const choicesOf = (secretSets: SecretSet[] | undefined): SecretSetChoice[] =>
  (secretSets ?? []).map((set) => ({ secretSetId: set.secretSetId, name: set.name, members: set.keys.length }));

export const PrebuildsScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/prebuilds" });
  const isOwner = useOwner(tenantId);
  const list = useListSearch(CONFIGURATION_SORTS, "UpdatedDescending");
  const configurations = useListPage(
    prebuildKeys.configurations(tenantId),
    list.query,
    useTenantApi(tenantId).listPrebuildConfigurationPage,
    list,
  );
  const newest = useNewestPrebuilds(tenantId, configurations.data?.items.map((item) => item.repository) ?? []);
  if (configurations.isError) {
    return <ProblemBlock error={configurations.error} onRetry={() => void configurations.refetch()} />;
  }
  const page = configurations.data && {
    ...configurations.data,
    items: configurations.data.items.map((configuration, index) => ({
      tenantId,
      configuration,
      newestBuildAt: newest[index]?.data?.startedAt ?? null,
    })),
  };
  return (
    <ConfigurationList
      tenantId={tenantId}
      list={list}
      page={page}
      isEmpty={configurations.isEmpty}
      refreshing={configurations.isPlaceholderData}
      isOwner={isOwner}
    />
  );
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
  const log = useBuildLog(tenantId, sessionId, newest.isError ? null : build);
  const { prebuildConfigurationId } = configuration;
  const configurationKey = prebuildKeys.configuration(tenantId, prebuildConfigurationId);
  const editKey = [...configurationKey, "edit"];
  const reread = () => void queryClient.invalidateQueries({ queryKey: configurationKey });
  const stored = async (saved: PrebuildConfiguration) => {
    await queryClient.cancelQueries({ queryKey: configurationKey, exact: true });
    queryClient.setQueryData(configurationKey, saved);
    void queryClient.invalidateQueries({ queryKey: prebuildKeys.all(tenantId) });
  };
  const setStatus = useMutation({
    mutationFn: (status: PrebuildStatusChoice) => api.setPrebuildConfigurationStatus(prebuildConfigurationId, status),
    onSuccess: stored,
  });
  const edit = useMutation({
    mutationKey: editKey,
    scope: { id: editKey.join("/") },
    mutationFn: (change: ConfigurationEdit) => {
      if (change.kind === "Fields") return api.updatePrebuildConfiguration(prebuildConfigurationId, change.patch);
      return change.attached
        ? api.attachPrebuildSecretSet(prebuildConfigurationId, change.secretSetId)
        : api.detachPrebuildSecretSet(prebuildConfigurationId, change.secretSetId);
    },
    onSuccess: stored,
    onError: reread,
  });
  const pendingEdits = useMutationState({
    filters: { mutationKey: editKey, status: "pending" },
    select: (mutation) => mutation.state.variables as ConfigurationEdit,
  });
  const offboard = useMutation({
    mutationFn: () => api.deletePrebuildConfiguration(prebuildConfigurationId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: configurationKey });
      void queryClient.invalidateQueries({ queryKey: prebuildKeys.all(tenantId) });
      void navigate({ to: "/t/$tenantId/prebuilds", params: { tenantId } });
    },
  });
  if (settings.isError) return <ProblemBlock error={settings.error} onRetry={() => void settings.refetch()} />;
  if (newest.isError) return <ProblemBlock error={newest.error} onRetry={() => void newest.refetch()} />;
  if (failure.isError) return <ProblemBlock error={failure.error} onRetry={() => void failure.refetch()} />;
  if (secretSets.isError) return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
  if (settings.isPending || newest.isPending || secretSets.isPending) {
    return <Skeleton aria-busy className="h-96 w-full max-w-5xl" />;
  }
  return (
    <ConfigurationPage
      tenantId={tenantId}
      configuration={configuration}
      build={build}
      failure={failure.data ?? null}
      log={{
        lines: log.data ?? [],
        sessionUrl: sessionId === null ? null : `/t/${tenantId}/sessions/${sessionId}`,
        error: log.error,
        onRetry: () => void log.refetch(),
      }}
      secretSets={choicesOf(secretSets.data)}
      failureLimit={settings.data.failureLimit}
      isOwner={isOwner}
      status={{
        onSet: (status) => setStatus.mutate(status),
        pending: setStatus.isPending ? (setStatus.variables ?? null) : null,
        error: setStatus.error,
      }}
      edit={{ onOpen: reread, onSave: (change) => edit.mutateAsync(change), pending: pendingEdits }}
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

interface TemplateOpening extends CheckTarget {
  template: TemplateChoice;
  replace: boolean;
}

const missingIn = (preview: UseQueryResult<PrebuildPreview>): "Devcontainer" | "CacheKey" | null => {
  if (preview.isError) return problemCode(preview.error) === "DevcontainerMissing" ? "Devcontainer" : null;
  return preview.data?.keyFiles.length === 0 ? "CacheKey" : null;
};

const blockedBy = (error: Error): BranchCheck => ({ kind: "Blocked", wording: wordingOf(failureOf(error)) });

const useBranchCheck = (tenantId: string, target: CheckTarget | null): { check: BranchCheck; recheck: () => void } => {
  const repository = target?.repository ?? "";
  const branch = target?.branch ?? "";
  const preview = usePrebuildPreview(tenantId, repository, branch, target !== null);
  const missing = missingIn(preview);
  const templates = usePrebuildTemplates(tenantId, missing !== null);
  const pullRequest = useTemplatePullRequest(tenantId, repository, branch, missing !== null);
  const recheck = () => {
    void preview.refetch();
    if (missing === null) return;
    void pullRequest.refetch();
    if (templates.isError) void templates.refetch();
  };
  const read = (): BranchCheck => {
    if (preview.isPending) return { kind: "Checking" };
    if (missing === null) {
      if (preview.isError) return blockedBy(preview.error);
      return { kind: preview.data.findings.length === 0 ? "Ready" : "Invalid", preview: preview.data };
    }
    if (templates.isError) return blockedBy(templates.error);
    if (pullRequest.isError) return blockedBy(pullRequest.error);
    if (templates.isPending || pullRequest.isPending) return { kind: "Checking" };
    return {
      kind: "Missing",
      missing,
      findings: preview.isError ? [] : preview.data.findings,
      templates: templates.data.flatMap((template) =>
        template.versions.slice(0, 1).map((version) => ({
          prebuildTemplateId: template.prebuildTemplateId,
          prebuildTemplateVersion: version.prebuildTemplateVersion,
          label: version.summary,
        })),
      ),
      pullRequest: pullRequest.data,
    };
  };
  return { check: read(), recheck };
};

export const OnboardPrebuildScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/prebuilds/new" });
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const settings = usePrebuildSettings(tenantId);
  const secretSets = useSecretSets(tenantId);
  const { listing } = useRepositoryListing(tenantId);
  const defaultBranchOf = (repository: string): string => {
    const choice = repositoryChoiceOf(listing, typedPathOf(repository), false);
    return choice?.kind === "Covered" ? choice.repository.defaultBranch : "";
  };
  const [target, setTarget] = useState<CheckTarget | null>(null);
  const { check, recheck } = useBranchCheck(tenantId, target);
  const openPullRequest = useMutation({
    mutationFn: ({ repository, branch, template, replace }: TemplateOpening) =>
      api.openPrebuildTemplatePullRequest({
        repository,
        branch: branch === "" ? undefined : branch,
        prebuildTemplateId: template.prebuildTemplateId,
        prebuildTemplateVersion: template.prebuildTemplateVersion,
        replace,
      }),
    onSuccess: async (opened, { repository, branch }) => {
      const queryKey = prebuildKeys.templatePullRequest(tenantId, repository, branch);
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData(queryKey, opened);
    },
  });
  const opening = openPullRequest.variables;
  const openingHere = opening?.repository === target?.repository && opening?.branch === target?.branch;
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
  if (secretSets.isError) return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
  if (settings.isPending || secretSets.isPending) return <Skeleton aria-busy className="h-96 w-full max-w-5xl" />;
  const refusal: Wording | null = onboard.isError ? wordingOf(failureOf(onboard.error)) : null;
  return (
    <OnboardingWizard
      tenantId={tenantId}
      initialStep={0}
      initialDraft={{
        repository: "",
        branch: null,
        secretSetIds: [],
        automaticBuilds: true,
        rebuildOnBaseImageChange: true,
      }}
      defaultBranchOf={defaultBranchOf}
      check={check}
      secretSets={choicesOf(secretSets.data)}
      maxSecretSets={settings.data.maxSecretSets}
      refusal={refusal}
      pullRequest={{
        onOpen: (template) => {
          if (target === null) return;
          const replace = check.kind === "Missing" && check.missing === "CacheKey";
          openPullRequest.mutate({ ...target, template, replace });
        },
        onCheckAgain: recheck,
        pending: openingHere && openPullRequest.isPending,
        error: openingHere ? openPullRequest.error : null,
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
