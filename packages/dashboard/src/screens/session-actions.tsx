import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { toast as notify } from "sonner";
import type { Session, SessionSummary } from "../api/port";
import { ConfirmDialog } from "../components/confirm-dialog";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { TEXT_LINK } from "../components/references";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../components/ui/dialog";
import { useTenantApi } from "../context";
import { sessionLabel } from "../fleet";
import { sessionListKey } from "../session-list";
import { showChangedSession } from "../session-view";

export const STOPPABLE: ReadonlySet<Session["state"]> = new Set(["Queued", "Starting", "Idle"]);
export const ARCHIVABLE: ReadonlySet<Session["state"]> = new Set(["Queued", "Idle", "Suspended", "Stopped", "Failed"]);

export type SessionAction = "stop" | "archive";

const QUEUED_BODY = "Tumpel deletes this queued start. Its prompt never runs, and the session cannot be opened again.";
const QUEUED_TOAST = "Deleted the queued start.";

const SessionActionDialog = ({
  tenantId,
  open,
  onClose,
  title,
  body,
  actionLabel,
  cancelLabel = "Cancel",
  pendingLabel,
  run,
  toast,
  queued,
  onDeleted,
}: {
  tenantId: string;
  open: boolean;
  onClose: () => void;
  title: string;
  body: ReactNode;
  actionLabel: string;
  cancelLabel?: string;
  pendingLabel: string;
  run: () => Promise<Session>;
  toast: string;
  queued: boolean;
  onDeleted: () => void;
}) => {
  const queryClient = useQueryClient();
  const action = useMutation({
    mutationFn: run,
    onSuccess: (session) => {
      const deleted = session.state === "Queued";
      void queryClient.invalidateQueries({ queryKey: sessionListKey(tenantId) });
      notify(deleted ? QUEUED_TOAST : toast);
      action.reset();
      if (deleted) {
        onDeleted();
        return;
      }
      showChangedSession(queryClient, tenantId, session);
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title={title}
      description={queued ? <p>{QUEUED_BODY}</p> : body}
      cancelLabel={cancelLabel}
      confirmLabel={actionLabel}
      pendingLabel={pendingLabel}
      destructive
      confirmDisabled={false}
      mutation={action}
      refusalActions={null}
      onConfirm={() => action.mutate()}
    />
  );
};

export const SessionActionDialogs = ({
  tenantId,
  sessionId,
  action,
  running,
  queued,
  onClose,
  onDeleted,
}: {
  tenantId: string;
  sessionId: string;
  action: SessionAction | null;
  running: boolean;
  queued: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) => {
  const api = useTenantApi(tenantId);
  return (
    <>
      <SessionActionDialog
        tenantId={tenantId}
        open={action === "stop"}
        onClose={onClose}
        title={running ? "Cancel the running turn and stop this session?" : "Stop this session?"}
        body={
          <>
            <p>
              {running
                ? "The turn stops at once and fails as cancelled. Tumpel snapshots what the box holds, then removes it."
                : "Tumpel snapshots the session now, then removes its box."}
            </p>
            <p>The next prompt boots a fresh box from that snapshot. A stopped session can be archived.</p>
          </>
        }
        actionLabel={running ? "Cancel turn and stop" : "Stop session"}
        cancelLabel={running ? "Keep running" : "Cancel"}
        pendingLabel="Stopping..."
        run={() => api.stopSession(sessionId, running)}
        toast="Stopping. Tumpel takes the last snapshot, then removes the box."
        queued={queued}
        onDeleted={onDeleted}
      />
      <SessionActionDialog
        tenantId={tenantId}
        open={action === "archive"}
        onClose={onClose}
        title="Archive this session?"
        body={
          <p>
            Archiving removes its box and deletes its snapshots. The transcript stays readable. It cannot be resumed.
          </p>
        }
        actionLabel="Archive"
        pendingLabel="Archiving..."
        run={() => api.archiveSession(sessionId)}
        toast="Archived. The transcript stays readable."
        queued={queued}
        onDeleted={onDeleted}
      />
    </>
  );
};

export const ArchiveSessionsDialog = ({
  tenantId,
  sessions: chosen,
  onClose,
  onArchived,
}: {
  tenantId: string;
  sessions: SessionSummary[];
  onClose: () => void;
  onArchived: () => void;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [sessions] = useState(chosen);
  const [unsent] = useState(() => new AbortController());
  const [stopping, setStopping] = useState(false);
  const includesQueued = sessions.some((session) => session.state === "Queued");
  const run = useMutation({
    mutationFn: () =>
      api.archiveSessions(
        sessions.map(({ sessionId }) => sessionId),
        unsent.signal,
      ),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: sessionListKey(tenantId) }),
    onSuccess: (outcomes) => {
      if (outcomes.some((outcome) => outcome.kind !== "Edited")) return;
      if (outcomes.length === sessions.length) onArchived();
      onClose();
    },
  });
  const outcomes = run.data ?? [];
  const refused = outcomes.filter((outcome) => outcome.kind === "Refused");
  const unknownCount = outcomes.filter((outcome) => outcome.kind === "Unrecognised").length;
  const finished = run.isError || run.isSuccess;
  const close = () => {
    if (!run.isPending) {
      onClose();
      return;
    }
    unsent.abort();
    setStopping(true);
  };
  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent>
        <DialogTitle>Archive {sessions.length} sessions?</DialogTitle>
        <DialogDescription render={<div className="grid gap-1" />}>
          <p>Archiving removes each box and deletes the snapshots.</p>
          <p>The transcripts stay readable. Archived sessions cannot be resumed.</p>
          {includesQueued && (
            <p>Tumpel deletes each queued start. Its prompt never runs, and the session cannot be opened again.</p>
          )}
        </DialogDescription>
        {run.error !== null && (
          <>
            <ProblemBlock error={run.error} />
            <p>
              Some of these sessions may already be archived. Close this and check the list before you archive again.
              The sessions that are still open stay selected.
            </p>
          </>
        )}
        {unknownCount > 0 && (
          <ProblemCard
            wording={{
              title: `${unknownCount} of ${outcomes.length} sessions may not be archived`,
              detail: "The service gave an answer for them that this version does not recognise.",
              fix: "Close this and check the list. The sessions that are still open stay selected.",
            }}
          />
        )}
        {refused.length > 0 && (
          <div role="alert" className="grid gap-2 rounded-lg border-2 border-destructive bg-card p-4 text-sm">
            <p className="font-semibold">
              {refused.length} of {outcomes.length} sessions were not archived
            </p>
            <ul className="grid gap-1">
              {sessions.map((session) => {
                const { sessionId } = session;
                const problem = refused.find((outcome) => outcome.sessionId === sessionId)?.problem;
                if (problem === undefined) return null;
                return (
                  <li key={sessionId}>
                    <Link
                      to="/t/$tenantId/sessions/$sessionId"
                      params={{ tenantId, sessionId }}
                      className={TEXT_LINK}
                      onClick={onClose}
                    >
                      {sessionLabel(session)}
                    </Link>
                    : {problem.detail}. {problem.fix}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={stopping && !finished} onClick={close} autoFocus>
            {finished ? "Close" : stopping ? "Stopping..." : "Cancel"}
          </Button>
          {!finished && (
            <Button variant="destructive" disabled={run.isPending} onClick={() => run.mutate()}>
              {run.isPending ? "Archiving..." : `Archive ${sessions.length}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
