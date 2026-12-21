import { useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { SessionLifecycleRead } from "../api/port";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { keys, useOwner, useSessionLifecycle } from "../queries";
import type { LifecycleKey } from "./lifecycle-timeouts";
import { SessionLifecycleSettings } from "./session-lifecycle-settings";

const saveQueues = new Map<string, Promise<unknown>>();

export const SettingsScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/settings" });
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const owner = useOwner(tenantId);
  const lifecycle = useSessionLifecycle(tenantId);

  const replaceOne = async (key: LifecycleKey, seconds: number | undefined): Promise<void> => {
    const stored = queryClient.getQueryData<SessionLifecycleRead>(keys.sessionLifecycle(tenantId));
    if (stored === undefined || stored.timeouts[key] === seconds) return;
    const { [key]: _replaced, ...rest } = stored.timeouts;
    const saved = await api.setSessionLifecycle(seconds === undefined ? rest : { ...rest, [key]: seconds });
    queryClient.setQueryData(keys.sessionLifecycle(tenantId), saved);
  };

  const save = (key: LifecycleKey, seconds: number | undefined): Promise<void> => {
    const result = (saveQueues.get(tenantId) ?? Promise.resolve()).then(() => replaceOne(key, seconds));
    saveQueues.set(
      tenantId,
      result.catch(() => undefined),
    );
    return result;
  };

  const section = () => {
    if (lifecycle.isPending) return <Skeleton aria-busy className="h-64 w-full max-w-2xl" />;
    if (lifecycle.isError) return <ProblemBlock error={lifecycle.error} onRetry={() => void lifecycle.refetch()} />;
    return <SessionLifecycleSettings read={lifecycle.data} isOwner={owner} onSave={save} />;
  };

  return (
    <>
      <PageHeader title="Settings" />
      {section()}
    </>
  );
};
