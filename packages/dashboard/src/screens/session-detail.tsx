import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  BotIcon,
  CircleDotIcon,
  CodeXmlIcon,
  PanelRightOpenIcon,
  RotateCwIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import type { z } from "zod";
import type { SessionSummary, SessionView } from "../api/port";
import { ProblemBlock } from "../components/problem-block";
import { StateLabel } from "../components/state-label";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { MessageScrollerProvider, useMessageScroller } from "../components/ui/message-scroller";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { personaName, queuedStartFailed, repositoryLabel, sessionLabel, takesPrompts } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { useHarnessCatalog, useSessions, useSessionView, useSharedPersonas } from "../queries";
import type { SessionViewSearchSchema } from "../sessions-search";
import { turnOptions } from "../transcript-queries";
import { SessionActionDialogs } from "./session-actions";
import { Composer, useSendTurn } from "./session-composer";
import { SessionPanel } from "./session-panel";
import { Transcript } from "./session-transcript";

const LIST_ROUTE = "/t/$tenantId/sessions";

export const PickSession = ({ tenantId }: { tenantId: string }) => {
  const none = useSessions(tenantId).data?.length === 0;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BotIcon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{none ? "Nothing to read yet" : "Pick a session"}</EmptyTitle>
        <EmptyDescription>
          {none ? "The transcript of your first session shows here." : "Its transcript shows here, live while it runs."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};

const OriginLinks = ({ session: { origin, spineItem } }: { session: SessionSummary }) => {
  if (origin.kind !== "Issue" && spineItem === undefined) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-4 text-sm">
      {origin.kind === "Issue" && (
        <a href={origin.htmlUrl} target="_blank" rel="noreferrer" className="inline-flex gap-1.5 text-primary">
          <CircleDotIcon className="size-4 self-center" aria-hidden /> Issue {origin.issueNumber}
        </a>
      )}
      {spineItem !== undefined && (
        <a href={spineItem} target="_blank" rel="noreferrer" className="inline-flex gap-1.5 text-primary">
          <SquareKanbanIcon className="size-4 self-center" aria-hidden /> Work item
        </a>
      )}
    </p>
  );
};

const FAILURES: Record<string, { title: string; advice: string }> = {
  TurnTimedOut: {
    title: "The last turn ran out of time",
    advice: "Its files are saved. Ask for a smaller step, or try the same prompt again.",
  },
  Evicted: {
    title: "The last turn stopped: the host ran short of memory",
    advice: "Its files are saved. Send the next prompt to go on from them, or try the same prompt again.",
  },
  Cancelled: {
    title: "The last turn was cancelled",
    advice: "Send the next prompt, or try the same prompt again.",
  },
};
const OTHER_FAILURE = { title: "The last turn failed", advice: "Fix what it names, then try the same prompt again." };

type FailedTurn = Extract<SessionSummary["lastTurn"], { state: "Failed" }>;

const LastTurnFailed = ({
  tenantId,
  session,
  lastTurn,
  onDismiss,
}: {
  tenantId: string;
  session: SessionSummary;
  lastTurn: FailedTurn;
  onDismiss: () => void;
}) => {
  const { scrollToEnd } = useMessageScroller();
  const retry = useSendTurn(tenantId, session.sessionId, scrollToEnd);
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const readPrompt = async () =>
    (await queryClient.ensureQueryData(turnOptions(api, tenantId, lastTurn.turnId))).prompt;
  const { title, advice } = queuedStartFailed(session)
    ? { title: "This session did not start", advice: "" }
    : (FAILURES[lastTurn.reason] ?? OTHER_FAILURE);
  const open = takesPrompts(session);
  return (
    <>
      <Alert variant="destructive" className="has-data-[slot=alert-action]:pr-12">
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription className="text-pretty wrap-anywhere">{lastTurn.detail}</AlertDescription>
        <p className="text-foreground">{open ? advice : "Fix what it names, then start a new session."}</p>
        {open && (
          <Button
            size="sm"
            variant="secondary"
            className="mt-2 justify-self-start"
            disabled={retry.isPending}
            onClick={() => retry.mutate(readPrompt)}
          >
            <RotateCwIcon aria-hidden /> Try again
          </Button>
        )}
        <AlertAction>
          <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={onDismiss}>
            <XIcon />
          </Button>
        </AlertAction>
      </Alert>
      {retry.isError && <ProblemBlock error={retry.error} />}
    </>
  );
};

const FailureAlert = ({ tenantId, session }: { tenantId: string; session: SessionSummary }) => {
  const [dismissedTurnId, setDismissedTurnId] = useState<string | null>(null);
  const { lastTurn, state } = session;
  if (lastTurn.state !== "Failed" || state === "Archived" || dismissedTurnId === lastTurn.turnId) return null;
  return (
    <LastTurnFailed
      key={lastTurn.turnId}
      tenantId={tenantId}
      session={session}
      lastTurn={lastTurn}
      onDismiss={() => setDismissedTurnId(lastTurn.turnId)}
    />
  );
};

const QueuedAlert = ({ tenantId }: { tenantId: string }) => (
  <Alert>
    <AlertTitle>Waiting for a host</AlertTitle>
    <AlertDescription className="text-pretty">
      Every host is full. This session starts on its own as soon as one has room.
    </AlertDescription>
    <Button
      size="sm"
      variant="secondary"
      className="mt-2 justify-self-start"
      nativeButton={false}
      render={<Link to="/t/$tenantId/hosts" params={{ tenantId }} search={{ state: [] }} />}
    >
      See the hosts
    </Button>
  </Alert>
);

export interface MemorySlots {
  alert: (session: SessionSummary) => ReactNode;
  section: (view: SessionView) => ReactNode;
}

const OpenSession = ({
  tenantId,
  view,
  memory,
  refresh,
  turnId,
  compactable,
  search,
}: {
  tenantId: string;
  view: SessionView;
  memory: MemorySlots | undefined;
  refresh: { error: Error | null; refetch: () => unknown };
  turnId: string | undefined;
  compactable: boolean;
  search: z.infer<typeof SessionViewSearchSchema>;
}) => {
  const navigate = useNavigate();
  const filters = useSearch({ from: LIST_ROUTE });
  const dialog = useHashDialog();
  const { session, turns } = view;
  const personas = useSharedPersonas(tenantId, session.personaId);
  const compact = compactable && search.compact[0] !== "0";
  const showPanel = (open: boolean) =>
    void navigate({ to: ".", search: (current) => ({ ...current, panel: open ? ["details"] : [] }) });
  const openWhole = () =>
    void navigate({
      to: "/t/$tenantId/sessions/$sessionId",
      params: { tenantId, sessionId: session.sessionId },
      search: { ...filters, ...search },
    });
  const toList = () => void navigate({ to: LIST_ROUTE, params: { tenantId }, search: filters });
  return (
    <MessageScrollerProvider key={turnId} autoScroll defaultScrollPosition="end">
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-2 md:px-8 md:pt-6">
          <div className="flex items-start gap-1">
            <h1 className="min-w-0 flex-1 text-lg font-title wrap-anywhere md:text-xl">{sessionLabel(session)}</h1>
            {compactable && (
              <Button
                variant={compact ? "ghost" : "secondary"}
                aria-pressed={!compact}
                onClick={() =>
                  void navigate({
                    to: ".",
                    search: (current) => ({ ...current, compact: compact ? ["0"] : [] }),
                    replace: true,
                  })
                }
              >
                <CodeXmlIcon aria-hidden /> <span className="max-md:sr-only">Raw lines</span>
              </Button>
            )}
            <Button variant="secondary" aria-expanded={search.panel.length > 0} onClick={() => showPanel(true)}>
              <PanelRightOpenIcon aria-hidden /> Details<span className="hidden md:inline"> and actions</span>
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <StateLabel state={session.state} />
            <span className="wrap-anywhere">{repositoryLabel(session.repository)}</span>
            {!personas.isPending && <span>{personaName(personas.data ?? [], session.personaId)}</span>}
          </div>
          <OriginLinks session={session} />
          {refresh.error !== null && <ProblemBlock error={refresh.error} onRetry={() => void refresh.refetch()} />}
          {memory?.alert(session) ?? <FailureAlert tenantId={tenantId} session={session} />}
          {session.state === "Queued" && !queuedStartFailed(session) && <QueuedAlert tenantId={tenantId} />}
        </header>
        <Transcript
          key={String(compact)}
          tenantId={tenantId}
          session={session}
          turns={turns}
          target={turnId}
          compact={compact}
          onWhole={openWhole}
        />
        <Composer
          tenantId={tenantId}
          session={session}
          running={turns.items.find((turn) => turn.state === "Running")}
          onSent={() => turnId !== undefined && openWhole()}
        />
      </div>
      {search.panel.length > 0 && (
        <SessionPanel tenantId={tenantId} view={view} memory={memory?.section(view)} onClose={() => showPanel(false)} />
      )}
      <SessionActionDialogs
        tenantId={tenantId}
        sessionId={session.sessionId}
        action={dialog.isOpen("stop") ? "stop" : dialog.isOpen("archive") ? "archive" : null}
        running={session.state === "Running"}
        queued={session.state === "Queued"}
        onClose={dialog.close}
        onDeleted={toList}
      />
    </MessageScrollerProvider>
  );
};

export const SessionDetailScreen = ({
  tenantId,
  sessionId,
  turnId,
  search,
  memory,
}: {
  tenantId: string;
  sessionId: string;
  turnId?: string;
  memory?: MemorySlots;
  search: z.infer<typeof SessionViewSearchSchema>;
}) => {
  const view = useSessionView(tenantId, sessionId);
  const catalog = useHarnessCatalog(tenantId, Number.POSITIVE_INFINITY);
  const filters = useSearch({ from: LIST_ROUTE });
  const failed = [view, catalog].find((read) => read.isError && read.data === undefined);
  if (failed !== undefined) {
    return (
      <div className="px-4 pt-3 md:px-8 md:pt-6">
        <ProblemBlock
          error={failed.error}
          onRetry={() => void failed.refetch()}
          actions={
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<Link to={LIST_ROUTE} params={{ tenantId }} search={filters} />}
            >
              Open Sessions
            </Button>
          }
        />
      </div>
    );
  }
  if (view.data === undefined || catalog.data === undefined) {
    return (
      <div aria-busy className="grid gap-3 px-4 pt-2 md:px-8 md:pt-6">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-64 max-w-4xl" />
      </div>
    );
  }
  const { harness, prebuildLayer } = view.data.session;
  const buildsPrebuild = prebuildLayer?.layer === "None" && prebuildLayer.reason === "BuildsPrebuild";
  const compactable =
    !buildsPrebuild && catalog.data.some((entry) => entry.harness === harness && entry.compactTranscript);
  return (
    <OpenSession
      key={sessionId}
      tenantId={tenantId}
      view={view.data}
      memory={memory}
      refresh={view}
      turnId={turnId}
      compactable={compactable}
      search={search}
    />
  );
};
