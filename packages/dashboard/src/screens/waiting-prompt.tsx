import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TurnSummary } from "../api/port";
import { ProblemBlock } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { sessionKey } from "../session-list";
import { isTranscriptKey, turnKey } from "../transcript-queries";

export const WaitingPrompt = ({ turn: { tenantId, sessionId, turnId } }: { turn: TurnSummary }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api.cancelTurn(turnId),
    onSuccess: (cancelled) => {
      queryClient.setQueryData(turnKey(tenantId, turnId), cancelled);
      return queryClient.invalidateQueries({
        queryKey: sessionKey(tenantId, sessionId),
        predicate: ({ queryKey }) => !isTranscriptKey(queryKey),
      });
    },
  });
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 text-sm text-muted-foreground">
        <p>This prompt is waiting to start.</p>
        <Button size="sm" variant="secondary" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          {cancel.isPending ? "Cancelling..." : "Cancel the prompt"}
        </Button>
      </div>
      {cancel.isError && <ProblemBlock error={cancel.error} />}
    </div>
  );
};
