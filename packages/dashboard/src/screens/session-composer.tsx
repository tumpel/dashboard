import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeftIcon, PlusIcon, SendIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { problemCode, type Session, type TurnSummary } from "../api/port";
import { ProblemBlock } from "../components/problem-block";
import { StartSessionLink } from "../components/start-session-link";
import { Button } from "../components/ui/button";
import { useMessageScroller } from "../components/ui/message-scroller";
import { Textarea } from "../components/ui/textarea";
import { useTenantApi } from "../context";
import { takesPrompts } from "../fleet";
import { keys } from "../queries";
import { addSentTurn, steersKey } from "../transcript-queries";

const FRAME = "grid grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-3 pb-24 md:px-8 md:pb-4";

const QUEUES: ReadonlySet<Session["state"]> = new Set(["Queued", "Starting", "Running", "Stopping"]);

const STEER_REFUSALS: ReadonlySet<ReturnType<typeof problemCode>> = new Set(["TurnNotRunning", "SteerUnsupported"]);

const closedNote = (session: Session): string => {
  if (session.state === "Archived") return "This session is archived, so it takes no more prompts.";
  if (session.state === "Queued") return "This session never started, so it takes no prompts.";
  if (session.state === "Unrecognised")
    return "This session is in a state this dashboard does not recognise. Reload the page to update the dashboard.";
  return "This session failed, so it takes no more prompts.";
};

const Closed = ({ tenantId, session }: { tenantId: string; session: Session }) => (
  <div className={FRAME}>
    <p className="text-sm text-muted-foreground">{closedNote(session)}</p>
    <div className="flex items-end gap-2">
      <Textarea disabled aria-label="Next prompt" placeholder="Send the next prompt" className="min-h-10 bg-card" />
      <StartSessionLink tenantId={tenantId} size="lg" className="h-10">
        <PlusIcon aria-hidden /> New session
      </StartSessionLink>
    </div>
  </div>
);

export const useSendTurn = (tenantId: string, sessionId: string, onSent: () => void) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (prompt: string) => api.sendTurn(sessionId, prompt),
    onSuccess: (turn) => {
      addSentTurn(queryClient, tenantId, turn);
      void queryClient.invalidateQueries({ queryKey: keys.session(tenantId, sessionId), exact: true });
      onSent();
    },
  });
};

export const Composer = ({
  tenantId,
  session,
  running,
  onSent,
}: {
  tenantId: string;
  session: Session;
  running: TurnSummary | undefined;
  onSent: () => void;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const { scrollToEnd } = useMessageScroller();
  const [draft, setDraft] = useState("");
  const showSent = () => {
    setDraft("");
    onSent();
    scrollToEnd();
  };
  const send = useSendTurn(tenantId, session.sessionId, showSent);
  const steer = useMutation({
    mutationFn: ({ turnId, prompt }: { turnId: string; prompt: string }) => api.steerTurn(turnId, prompt),
    onSuccess: ({ turnId }) => {
      void queryClient.invalidateQueries({ queryKey: steersKey(tenantId, turnId) });
      showSent();
    },
  });
  if (!takesPrompts(session)) return <Closed tenantId={tenantId} session={session} />;
  const prompt = draft.trim();
  const steered = session.harness === "ClaudeCode" ? running : undefined;
  const pending = send.isPending || steer.isPending;
  const label =
    steered !== undefined
      ? "Steer the running turn"
      : QUEUES.has(session.state)
        ? "Queue the next prompt"
        : "Send the next prompt";
  const submit = () => {
    if (prompt === "" || pending) return;
    if (steered === undefined) send.mutate(prompt);
    else steer.mutate({ turnId: steered.turnId, prompt });
  };
  const sendInstead = () => {
    steer.reset();
    send.mutate(prompt);
  };
  return (
    <form
      className={FRAME}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit();
      }}
    >
      {send.isError && <ProblemBlock error={send.error} />}
      {steer.isError && (
        <ProblemBlock
          error={steer.error}
          actions={
            STEER_REFUSALS.has(problemCode(steer.error)) && (
              <Button size="sm" variant="secondary" disabled={prompt === ""} onClick={sendInstead}>
                Send it as the next prompt
              </Button>
            )
          }
        />
      )}
      <div className="flex items-end gap-2">
        <Textarea
          aria-label={label}
          placeholder={label}
          value={draft}
          onChange={({ target }) => {
            send.reset();
            steer.reset();
            setDraft(target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
            event.preventDefault();
            submit();
          }}
          className="max-h-48 min-h-10 flex-1 bg-card"
        />
        <Button type="submit" size="lg" className="h-10" disabled={pending}>
          {steered === undefined ? <SendIcon aria-hidden /> : <ArrowRightLeftIcon aria-hidden />}
          {steered === undefined ? "Send" : "Steer"}
        </Button>
      </div>
    </form>
  );
};
