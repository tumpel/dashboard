import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { ArrowRightLeftIcon, PlusIcon, RotateCwIcon, SendIcon } from "lucide-react";
import { type FormEvent, useEffect, useRef } from "react";
import { problemCode, type SessionSummary, type TurnSummary } from "../api/port";
import { ProblemBlock } from "../components/problem-block";
import { StartSessionLink } from "../components/start-session-link";
import { Button } from "../components/ui/button";
import { useMessageScroller } from "../components/ui/message-scroller";
import { Textarea } from "../components/ui/textarea";
import { useTenantApi } from "../context";
import { ANSWER_HASH } from "../crew-trail";
import { useDraft } from "../drafts";
import { BUSY, takesPrompts } from "../fleet";
import { pauseKey, showTurn } from "../session-view";
import { steersKey, turnOptions } from "../transcript-queries";

const FRAME =
  "grid grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] desktop:px-8 desktop:pt-3 desktop:pb-4";

const STEER_REFUSALS: ReadonlySet<ReturnType<typeof problemCode>> = new Set(["TurnNotRunning", "SteerUnsupported"]);

const closedNote = (session: SessionSummary): string => {
  if (session.state === "Queued") return "This session never started, so it takes no prompts.";
  if (session.state === "Unrecognised")
    return "This session is in a state this dashboard does not recognise. Reload the page to update the dashboard.";
  return "This session failed, so it takes no more prompts.";
};

const Closed = ({ tenantId, session }: { tenantId: string; session: SessionSummary }) => (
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

interface Submission {
  revision?: number;
  readPrompt: () => string | Promise<string>;
}

export const useSendTurn = (tenantId: string, sessionId: string, onSent: (revision?: number) => void) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ readPrompt }: Submission) => api.sendTurn(sessionId, await readPrompt()),
    onSuccess: (turn, { revision }) => {
      onSent(revision);
      return showTurn(queryClient, tenantId, turn);
    },
  });
};

export const useRetryTurn = ({ tenantId, sessionId, lastTurnId }: SessionSummary) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const { scrollToEnd } = useMessageScroller();
  const { mutate, isPending, isError, error } = useSendTurn(tenantId, sessionId, () => scrollToEnd());
  const readPrompt = async () => (await queryClient.ensureQueryData(turnOptions(api, tenantId, lastTurnId))).prompt;
  return { send: () => mutate({ readPrompt }), isPending, isError, error };
};

export const TryAgain = ({ retry: { send, isPending } }: { retry: ReturnType<typeof useRetryTurn> }) => (
  <Button size="sm" variant="secondary" className="justify-self-start" disabled={isPending} onClick={send}>
    <RotateCwIcon aria-hidden /> Try again
  </Button>
);

const useFocusToAnswer = () => {
  const box = useRef<HTMLTextAreaElement>(null);
  const asked = useLocation({ select: ({ hash, state }) => (hash === ANSWER_HASH ? (state.key ?? hash) : undefined) });
  useEffect(() => {
    if (asked !== undefined) box.current?.focus();
  }, [asked]);
  return box;
};

export const Composer = ({
  tenantId,
  session,
  running,
  onSent,
}: {
  tenantId: string;
  session: SessionSummary;
  running: TurnSummary | undefined;
  onSent: () => void;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const { scrollToEnd } = useMessageScroller();
  const box = useFocusToAnswer();
  const { text: draft, revision, survivesReload, write, clearRevision } = useDraft(session.sessionId);
  const showSent = (submitted?: number) => {
    if (submitted !== undefined) clearRevision(submitted);
    onSent();
    scrollToEnd();
  };
  const send = useSendTurn(tenantId, session.sessionId, showSent);
  const steer = useMutation({
    mutationFn: ({ turnId, prompt }: { turnId: string; prompt: string; revision: number }) =>
      api.steerTurn(turnId, prompt),
    onSuccess: ({ turnId }, { revision }) => {
      void queryClient.invalidateQueries({ queryKey: steersKey(tenantId, turnId) });
      void queryClient.invalidateQueries({ queryKey: pauseKey(tenantId, session.sessionId) });
      showSent(revision);
    },
  });
  if (!takesPrompts(session)) return <Closed tenantId={tenantId} session={session} />;
  const prompt = draft.trim();
  const steered = session.harness === "ClaudeCode" ? running : undefined;
  const pending = send.isPending || steer.isPending;
  const label =
    steered !== undefined
      ? "Steer the running turn"
      : BUSY.has(session.state)
        ? "Queue the next prompt"
        : "Send the next prompt";
  const submit = () => {
    if (prompt === "" || pending) return;
    if (steered === undefined) send.mutate({ revision, readPrompt: () => prompt });
    else steer.mutate({ turnId: steered.turnId, prompt, revision });
  };
  const sendInstead = () => {
    steer.reset();
    send.mutate({ revision, readPrompt: () => prompt });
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
      {session.state === "Archived" && (
        <p className="text-sm text-pretty text-muted-foreground max-sm:text-xs">
          This session is archived. The next prompt starts it on a fresh box: its files are gone, and the agent does not
          remember earlier turns.
        </p>
      )}
      {!survivesReload && (
        <p role="status" className="text-sm text-muted-foreground">
          This browser cannot save your text. Send it before you reload or close this page.
        </p>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          ref={box}
          aria-label={label}
          placeholder={label}
          value={draft}
          onChange={({ target }) => {
            send.reset();
            steer.reset();
            write(target.value);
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
