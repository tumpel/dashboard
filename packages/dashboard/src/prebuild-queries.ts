import { queryOptions, skipToken } from "@tanstack/react-query";
import { failureOf, type PrebuildPreview, type PrebuildTemplateVersion, type TumpelApi } from "./api/port.ts";
import type { PrebuildListState } from "./prebuild-rows.ts";

export const prebuildKeys = {
  all: (tenantId: string) => [tenantId, "prebuilds"] as const,
  latest: (tenantId: string, state: PrebuildListState | null) => [tenantId, "prebuilds", "latest", state] as const,
  list: (tenantId: string, repository: string) => [tenantId, "prebuilds", "repository", repository] as const,
  failure: (tenantId: string, prebuildId: string) => [tenantId, "prebuildFailures", prebuildId] as const,
};

export const prebuildListOptions = (api: Pick<TumpelApi, "listPrebuilds">, tenantId: string, repository: string) =>
  queryOptions({
    queryKey: prebuildKeys.list(tenantId, repository),
    queryFn: () => api.listPrebuilds(repository),
  });

export const latestPrebuildsOptions = (
  api: Pick<TumpelApi, "listLatestPrebuilds">,
  tenantId: string,
  state: PrebuildListState | null,
) =>
  queryOptions({
    queryKey: prebuildKeys.latest(tenantId, state),
    queryFn: () => api.listLatestPrebuilds(state ?? undefined),
  });

export const prebuildFailureOptions = (
  api: Pick<TumpelApi, "getPrebuildFailure">,
  tenantId: string,
  prebuildId: string,
) =>
  queryOptions({
    queryKey: prebuildKeys.failure(tenantId, prebuildId),
    queryFn: () => api.getPrebuildFailure(prebuildId),
    staleTime: Number.POSITIVE_INFINITY,
  });

export const templateKeys = {
  list: (tenantId: string) => [tenantId, "prebuildTemplates"] as const,
  version: (tenantId: string, prebuildTemplateId: string, prebuildTemplateVersion: number) =>
    [tenantId, "prebuildTemplates", prebuildTemplateId, prebuildTemplateVersion] as const,
  repositoryConfig: (tenantId: string, repository: string, personaId: string) =>
    [tenantId, "prebuildPreviews", repository, personaId, "RepositoryFile"] as const,
  preview: (tenantId: string, repository: string, personaId: string, digest: string) =>
    [tenantId, "prebuildPreviews", repository, personaId, "Supplied", digest] as const,
  pullRequest: (tenantId: string, repository: string) =>
    [tenantId, "prebuildTemplatePullRequests", repository] as const,
};

export const prebuildTemplatesOptions = (api: Pick<TumpelApi, "listPrebuildTemplates">, tenantId: string) =>
  queryOptions({
    queryKey: templateKeys.list(tenantId),
    queryFn: () => api.listPrebuildTemplates(),
  });

export const prebuildTemplateOptions = (
  api: Pick<TumpelApi, "getPrebuildTemplate">,
  tenantId: string,
  prebuildTemplateId: string,
  prebuildTemplateVersion: number,
) =>
  queryOptions({
    queryKey: templateKeys.version(tenantId, prebuildTemplateId, prebuildTemplateVersion),
    queryFn: () => api.getPrebuildTemplate(prebuildTemplateId, prebuildTemplateVersion),
    staleTime: Number.POSITIVE_INFINITY,
  });

export type RepositoryConfig = { kind: "Present"; preview: PrebuildPreview } | { kind: "Missing" };

export const repositoryConfigOptions = (
  api: Pick<TumpelApi, "previewPrebuild">,
  tenantId: string,
  repository: string,
  personaId: string | null,
) =>
  queryOptions({
    queryKey: templateKeys.repositoryConfig(tenantId, repository, personaId ?? ""),
    queryFn:
      personaId === null
        ? skipToken
        : () =>
            api
              .previewPrebuild({ source: "RepositoryFile", repository, personaId })
              .then((preview): RepositoryConfig => ({ kind: "Present", preview }))
              .catch((error: unknown): RepositoryConfig => {
                const failure = failureOf(error);
                if (failure.kind === "Problem" && failure.problem.code === "DevcontainerMissing") {
                  return { kind: "Missing" };
                }
                throw error;
              }),
  });

export const templatePreviewOptions = (
  api: Pick<TumpelApi, "previewPrebuild">,
  tenantId: string,
  repository: string,
  personaId: string | null,
  template: PrebuildTemplateVersion | undefined,
) =>
  queryOptions({
    queryKey: templateKeys.preview(tenantId, repository, personaId ?? "", template?.digest ?? ""),
    queryFn:
      personaId === null || template === undefined
        ? skipToken
        : () => api.previewPrebuild({ source: "Supplied", repository, personaId, devcontainer: template.devcontainer }),
  });

export const templatePullRequestOptions = (
  api: Pick<TumpelApi, "getTemplatePullRequest">,
  tenantId: string,
  repository: string,
) =>
  queryOptions({
    queryKey: templateKeys.pullRequest(tenantId, repository),
    queryFn: () => api.getTemplatePullRequest(repository),
  });
