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

type Draft = { text: string };

export const SessionTitleSection = ({ tenantId, session }: { tenantId: string; session: SessionSummary }) => {
  const id = useId();
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const { sessionId, name } = session;
  const title = sessionLabel(session);
  const [draft, setDraft] = useState<Draft>();
  const save = useMutation({
    scope: { id: `title ${sessionId}` },
    mutationFn: ({ text }: Draft) => api.setSessionTitle(sessionId, text.trim()),
    onSuccess: (changed, sent) => {
      setDraft((current) => (current === sent ? undefined : current));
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
          value={draft?.text ?? title}
          maxLength={SESSION_TITLE_LIMIT}
          onChange={({ target }) => setDraft({ text: target.value })}
          onKeyDown={({ key, currentTarget }) => key === "Enter" && currentTarget.blur()}
          onBlur={() => {
            if (draft?.text.trim()) save.mutate(draft);
            else setDraft(undefined);
          }}
        />
      </Field>
      {save.isError && <ProblemBlock error={save.error} />}
    </ReadSection>
  );
};
