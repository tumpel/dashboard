import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { PrebuildSettingsPatch, SessionLifecycleRead } from "../api/port";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { prebuildKeys, usePrebuildSettings } from "../prebuild-queries";
import { keys, useOwner, useSessionLifecycle } from "../queries";
import type { LifecycleKey } from "./lifecycle-timeouts";
import { PrebuildSettingsCard } from "./prebuild/prebuild-settings";
import { SessionLifecycleSettings } from "./session-lifecycle-settings";

interface LifecycleChange {
  key: LifecycleKey;
  seconds: number | undefined;
}

export const SettingsScreen = ({ wakes }: { wakes?: ReactNode }) => {
  const { tenantId } = useParams({ from: "/t/$tenantId/settings" });
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const owner = useOwner(tenantId);
  const lifecycle = useSessionLifecycle(tenantId);

  const lifecycleKey = keys.sessionLifecycle(tenantId);
  const replaceOne = useMutation({
    scope: { id: lifecycleKey.join("/") },
    mutationFn: async ({ key, seconds }: LifecycleChange): Promise<void> => {
      const stored = queryClient.getQueryData<SessionLifecycleRead>(lifecycleKey);
      if (stored === undefined || stored.timeouts[key] === seconds) return;
      const { [key]: _replaced, ...rest } = stored.timeouts;
      const saved = await api.setSessionLifecycle(seconds === undefined ? rest : { ...rest, [key]: seconds });
      await queryClient.cancelQueries({ queryKey: lifecycleKey, exact: true });
      queryClient.setQueryData(lifecycleKey, saved);
    },
  });

  const prebuildSettings = usePrebuildSettings(tenantId);
  const savePrebuildSettings = useMutation({
    scope: { id: prebuildKeys.settings(tenantId).join("/") },
    mutationFn: (patch: PrebuildSettingsPatch) => api.updatePrebuildSettings(patch),
    onSuccess: async (saved) => {
      await queryClient.cancelQueries({ queryKey: prebuildKeys.settings(tenantId), exact: true });
      queryClient.setQueryData(prebuildKeys.settings(tenantId), saved);
    },
  });

  const prebuildSection = () => {
    if (prebuildSettings.isPending) return <Skeleton aria-busy className="h-48 w-full max-w-2xl" />;
    if (prebuildSettings.isError) {
      return <ProblemBlock error={prebuildSettings.error} onRetry={() => void prebuildSettings.refetch()} />;
    }
    return (
      <PrebuildSettingsCard
        settings={prebuildSettings.data}
        isOwner={owner}
        onSave={(patch) => savePrebuildSettings.mutateAsync(patch)}
      />
    );
  };

  const section = () => {
    if (lifecycle.isPending) return <Skeleton aria-busy className="h-64 w-full max-w-2xl" />;
    if (lifecycle.isError) return <ProblemBlock error={lifecycle.error} onRetry={() => void lifecycle.refetch()} />;
    return (
      <SessionLifecycleSettings
        read={lifecycle.data}
        isOwner={owner}
        onSave={(key, seconds) => replaceOne.mutateAsync({ key, seconds })}
      />
    );
  };

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6">
        {section()}
        {wakes}
        {prebuildSection()}
      </div>
    </>
  );
};
