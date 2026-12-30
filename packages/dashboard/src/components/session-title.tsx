import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { SessionSummary } from "../api/port";
import { useTenantApi } from "../context";
import { sessionLabel } from "../fleet";
import { sessionKey, sessionListKey } from "../session-list";
import { showChangedSession } from "../session-view";
import { Field } from "./field";
import { ProblemBlock } from "./problem-block";
import { ReadSection } from "./read-section";
import { Input } from "./ui/input";

export const SESSION_TITLE_LIMIT = 120;

export const SessionTitleSection = ({ tenantId, session }: { tenantId: string; session: SessionSummary }) => {
  const id = useId();
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const { sessionId, name } = session;
  const title = sessionLabel(session);
  const [draft, setDraft] = useState<string>();
  const save = useMutation({
    scope: { id: `title ${sessionId}` },
    mutationFn: (next: string) => api.setSessionTitle(sessionId, next),
    onSuccess: (changed, sent) => {
      setDraft((current) => (current?.trim() === sent ? undefined : current));
      showChangedSession(queryClient, tenantId, changed);
      void queryClient.invalidateQueries({ queryKey: sessionKey(tenantId, sessionId) });
      void queryClient.invalidateQueries({ queryKey: sessionListKey(tenantId) });
    },
  });
  return (
    <ReadSection title="Title">
      <Field
        id={id}
        label="What this session is called"
        error={null}
        hint={
          name === undefined || name === title
            ? "Saves when you leave the field."
            : `Saves when you leave the field. Its short name stays ${name}.`
        }
      >
        <Input
          id={id}
          value={draft ?? title}
          maxLength={SESSION_TITLE_LIMIT}
          onChange={({ target }) => setDraft(target.value)}
          onKeyDown={({ key, currentTarget }) => key === "Enter" && currentTarget.blur()}
          onBlur={() => {
            const next = draft?.trim();
            if (next === undefined || (save.isPending && next === save.variables)) return;
            if (next === "" || (!save.isPending && next === title)) setDraft(undefined);
            else save.mutate(next);
          }}
        />
      </Field>
      {save.isError && <ProblemBlock error={save.error} />}
    </ReadSection>
  );
};
