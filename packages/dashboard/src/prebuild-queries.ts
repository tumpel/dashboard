import { type QueryStatus, skipToken, useQueries, useQuery } from "@tanstack/react-query";
import type { Prebuild } from "./api/port.ts";
import { useTenantApi } from "./context.tsx";
import { drainTranscript, TRANSCRIPT_PAGE_BYTES } from "./transcript.ts";

const BUILD_POLL_MS = 5_000;
const LOG_TAIL_LINES = 20;
const FINISHED_BUILD_STATES: ReadonlySet<Prebuild["status"]["state"]> = new Set(["Done", "Failed"]);

export const prebuildKeys = {
  all: (tenantId: string) => [tenantId, "prebuilds"] as const,
  configurations: (tenantId: string) => [tenantId, "prebuilds", "configurations"] as const,
  everyConfiguration: (tenantId: string) => [tenantId, "prebuilds", "everyConfiguration"] as const,
  configuration: (tenantId: string, prebuildConfigurationId: string) =>
    [tenantId, "prebuilds", "configurations", prebuildConfigurationId] as const,
  configurationOf: (tenantId: string, repository: string) =>
    [tenantId, "prebuilds", "configurationOf", repository] as const,
  newest: (tenantId: string, repository: string) => [tenantId, "prebuilds", "newest", repository] as const,
  failure: (tenantId: string, prebuildId: string) => [tenantId, "prebuilds", "failure", prebuildId] as const,
  log: (tenantId: string, sessionId: string) => [tenantId, "prebuilds", "log", sessionId] as const,
  settings: (tenantId: string) => [tenantId, "prebuilds", "settings"] as const,
  preview: (tenantId: string, repository: string, branch: string) =>
    [tenantId, "prebuilds", "preview", repository, branch] as const,
  templates: (tenantId: string) => [tenantId, "prebuilds", "templates"] as const,
  templatePullRequest: (tenantId: string, repository: string, branch: string) =>
    [tenantId, "prebuilds", "templatePullRequest", repository, branch] as const,
};

const buildPoll = (readStatus: QueryStatus, build: Prebuild | null | undefined): number | false => {
  if (readStatus === "error" || build === null || build === undefined) return false;
  return FINISHED_BUILD_STATES.has(build.status.state) ? false : BUILD_POLL_MS;
};

export const usePrebuildConfiguration = (tenantId: string, prebuildConfigurationId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.configuration(tenantId, prebuildConfigurationId),
    queryFn: () => api.getPrebuildConfiguration(prebuildConfigurationId),
  });
};

export const usePrebuildConfigurations = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.everyConfiguration(tenantId),
    queryFn: () => api.listPrebuildConfigurations(),
  });
};

export const usePrebuildConfigurationOf = (tenantId: string, repository: string | null) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.configurationOf(tenantId, repository ?? ""),
    queryFn:
      repository === null
        ? skipToken
        : () => api.listPrebuildConfigurations(repository).then((found) => found[0] ?? null),
  });
};

export const useNewestPrebuild = (tenantId: string, repository: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.newest(tenantId, repository),
    queryFn: () => api.newestPrebuild(repository),
    refetchInterval: ({ state }) => buildPoll(state.status, state.data),
  });
};

export const useNewestPrebuilds = (tenantId: string, repositories: readonly string[]) => {
  const api = useTenantApi(tenantId);
  return useQueries({
    queries: repositories.map((repository) => ({
      queryKey: prebuildKeys.newest(tenantId, repository),
      queryFn: () => api.newestPrebuild(repository),
    })),
  });
};

export const usePrebuildFailure = (tenantId: string, build: Prebuild | null) => {
  const api = useTenantApi(tenantId);
  const prebuildId = build?.status.state === "Failed" ? build.prebuildId : null;
  return useQuery({
    queryKey: prebuildKeys.failure(tenantId, prebuildId ?? ""),
    queryFn: prebuildId === null ? skipToken : () => api.getPrebuildFailure(prebuildId),
  });
};

export const useBuildLog = (tenantId: string, sessionId: string | null, build: Prebuild | null) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.log(tenantId, sessionId ?? ""),
    queryFn:
      sessionId === null
        ? skipToken
        : drainTranscript((after, signal) =>
            api.readTranscript(sessionId, { after, maxBytes: TRANSCRIPT_PAGE_BYTES }, signal),
          ),
    select: (view) => view.lines.slice(-LOG_TAIL_LINES).map((line) => line.text),
    refetchInterval: ({ state }) => buildPoll(state.status, build),
    gcTime: 0,
  });
};

export const usePrebuildSettings = (tenantId: string) => {
  const api = useTenantApi(tenantId);
  return useQuery({ queryKey: prebuildKeys.settings(tenantId), queryFn: () => api.getPrebuildSettings() });
};

export const usePrebuildPreview = (tenantId: string, repository: string, branch: string, enabled: boolean) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.preview(tenantId, repository, branch),
    queryFn: enabled ? () => api.previewPrebuild(repository, branch) : skipToken,
  });
};

export const usePrebuildTemplates = (tenantId: string, enabled: boolean) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.templates(tenantId),
    queryFn: enabled ? () => api.listPrebuildTemplates() : skipToken,
  });
};

export const useTemplatePullRequest = (tenantId: string, repository: string, branch: string, enabled: boolean) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    queryKey: prebuildKeys.templatePullRequest(tenantId, repository, branch),
    queryFn: enabled ? () => api.getPrebuildTemplatePullRequest(repository, branch) : skipToken,
  });
};
