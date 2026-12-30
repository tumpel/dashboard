import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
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
  const save = useMutation({
    mutationFn: (next: string) => api.setSessionTitle(sessionId, next),
    onSuccess: (changed) => {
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
          key={`${sessionId} ${title}`}
          id={id}
          defaultValue={title}
          maxLength={SESSION_TITLE_LIMIT}
          onKeyDown={({ key, currentTarget }) => key === "Enter" && currentTarget.blur()}
          onBlur={({ target }) => {
            const next = target.value.trim();
            if (next === "") target.value = title;
            else if (next !== title) save.mutate(next);
          }}
        />
      </Field>
      {save.isError && <ProblemBlock error={save.error} />}
    </ReadSection>
  );
};
