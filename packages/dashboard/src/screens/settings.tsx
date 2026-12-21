import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { SessionLifecycleRead } from "../api/port";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { keys, useOwner, useSessionLifecycle } from "../queries";
import type { LifecycleKey } from "./lifecycle-timeouts";
import { SessionLifecycleSettings } from "./session-lifecycle-settings";

interface LifecycleChange {
  key: LifecycleKey;
  seconds: number | undefined;
}

export const SettingsScreen = () => {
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
      {section()}
    </>
  );
};
