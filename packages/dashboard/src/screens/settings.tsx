import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { SessionLifecycleTimeouts } from "../api/port";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { keys, useOwner, useSessionLifecycle } from "../queries";
import { SessionLifecycleSettings } from "./session-lifecycle-settings";

export const SettingsScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/settings" });
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const owner = useOwner(tenantId);
  const lifecycle = useSessionLifecycle(tenantId);
  const save = useMutation({
    mutationFn: (timeouts: SessionLifecycleTimeouts) => api.setSessionLifecycle(timeouts),
    onSuccess: (saved) => queryClient.setQueryData(keys.sessionLifecycle(tenantId), saved),
  });

  const section = () => {
    if (lifecycle.isPending) return <Skeleton aria-busy className="h-64 w-full max-w-2xl" />;
    if (lifecycle.isError) return <ProblemBlock error={lifecycle.error} onRetry={() => void lifecycle.refetch()} />;
    return <SessionLifecycleSettings read={lifecycle.data} isOwner={owner} onSave={save.mutateAsync} />;
  };

  return (
    <>
      <PageHeader title="Settings" />
      {section()}
    </>
  );
};
