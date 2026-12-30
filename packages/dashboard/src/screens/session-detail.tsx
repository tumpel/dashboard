import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { BotIcon, CodeXmlIcon, PanelRightOpenIcon } from "lucide-react";
import type { z } from "zod";
import type { SessionSummary, SessionView } from "../api/port";
import { PausedNote } from "../components/crew-work";
import { BackLink, ItemHeader } from "../components/item-header";
import { ProblemBlock } from "../components/problem-block";
import { PersonaLink, RepositoryLink } from "../components/references";
import { SessionState } from "../components/session-lines";
import { TIGHT_LINKS } from "../components/tight-links";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { MessageScrollerProvider } from "../components/ui/message-scroller";
import { Skeleton } from "../components/ui/skeleton";
import { WorkItemLink, workItemsOf } from "../components/work-item";
import { useCrew } from "../crew-queries";
import { queuedStartFailed, repositoryLabel, sessionLabel, takesPrompts } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { useHarnessCatalog, useSessionSubscription, useSessions, useSessionView } from "../queries";
import type { SessionViewSearchSchema } from "../sessions-search";
import { SessionActionDialogs } from "./session-actions";
import { Composer } from "./session-composer";
import { SessionPanel } from "./session-panel";
import { Transcript } from "./session-transcript";
import { LastTurnEnding, QueuedAlert } from "./turn-endings";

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

const MetaLine = ({ tenantId, session }: { tenantId: string; session: SessionSummary }) => {
  const items = workItemsOf(session);
  const repository = repositoryLabel(session.repository);
  const isShown = items.some((address) => address.startsWith(`https://github.com/${repository}/`));
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-sm whitespace-nowrap text-muted-foreground max-sm:text-xs",
        TIGHT_LINKS,
      )}
    >
      <SessionState session={session} />
      {!isShown && (
        <span className="max-w-full truncate">
          <RepositoryLink repository={session.repository} />
        </span>
      )}
      {items.map((address) => (
        <WorkItemLink key={address} address={address} />
      ))}
      <PersonaLink tenantId={tenantId} personaId={session.personaId} />
    </div>
  );
};

type HeaderProps = Pick<Parameters<typeof ItemHeader>[0], "title" | "actions" | "children">;

const HeaderFromList = ({ tenantId, ...header }: HeaderProps & { tenantId: string }) => {
  const filters = useSearch({ from: LIST_ROUTE });
  return (
    <ItemHeader
      back="Sessions"
      backLink={<Link to={LIST_ROUTE} params={{ tenantId }} search={filters} />}
      {...header}
    />
  );
};

const HeaderFromCrew = ({
  tenantId,
  crewId,
  work,
  ...header
}: HeaderProps & { tenantId: string; crewId: string; work: string | undefined }) => {
  const crew = useCrew(tenantId, crewId);
  return (
    <ItemHeader
      back={crew.data?.name ?? "Crew"}
      backLink={<Link to="/t/$tenantId/crews/$crewId" params={{ tenantId, crewId }} hash={work} />}
      {...header}
    />
  );
};

const OpenSession = ({
  tenantId,
  view,
  refresh,
  turnId,
  compactable,
  search,
}: {
  tenantId: string;
  view: SessionView;
  refresh: { error: Error | null; refetch: () => unknown };
  turnId: string | undefined;
  compactable: boolean;
  search: z.infer<typeof SessionViewSearchSchema>;
}) => {
  const navigate = useNavigate();
  const filters = useSearch({ from: LIST_ROUTE });
  const dialog = useHashDialog();
  const { session, turns } = view;
  const {
    crew: [crewId],
    crewWork: [crewWork],
  } = search;
  const subscription = useSessionSubscription(tenantId, session.sessionId).data;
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
  const showLines = () =>
    void navigate({
      to: ".",
      search: (current) => ({ ...current, compact: compact ? ["0"] : [] }),
      replace: true,
    });
  const header: HeaderProps = {
    title: sessionLabel(session),
    actions: (
      <>
        {compactable && (
          <Button variant={compact ? "ghost" : "secondary"} aria-pressed={!compact} onClick={showLines}>
            <CodeXmlIcon aria-hidden /> <span className="sr-only @3xl:not-sr-only">Raw lines</span>
          </Button>
        )}
        <Button variant="secondary" aria-expanded={search.panel.length > 0} onClick={() => showPanel(true)}>
          <PanelRightOpenIcon aria-hidden /> Details
          <span className="hidden @3xl:inline">and actions</span>
        </Button>
      </>
    ),
    children: <MetaLine tenantId={tenantId} session={session} />,
  };
  return (
    <MessageScrollerProvider key={turnId} autoScroll defaultScrollPosition="end">
      <div data-item="reading" className="flex min-h-0 flex-1 flex-col">
        <header className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-1.5 md:pt-4 desktop:px-8 desktop:pt-6">
          {crewId === undefined ? (
            <HeaderFromList tenantId={tenantId} {...header} />
          ) : (
            <HeaderFromCrew tenantId={tenantId} crewId={crewId} work={crewWork} {...header} />
          )}
          {refresh.error !== null && <ProblemBlock error={refresh.error} onRetry={() => void refresh.refetch()} />}
        </header>
        <Transcript
          key={String(compact)}
          tenantId={tenantId}
          session={session}
          turns={turns}
          target={turnId}
          compact={compact}
          ending={
            <>
              <LastTurnEnding session={session} />
              {subscription?.state === "Paused" && takesPrompts(session) && (
                <PausedNote tenantId={tenantId} work={subscription} />
              )}
              {session.state === "Queued" && !queuedStartFailed(session) && <QueuedAlert tenantId={tenantId} />}
            </>
          }
          onWhole={openWhole}
        />
        <Composer
          tenantId={tenantId}
          session={session}
          running={turns.items.find((turn) => turn.state === "Running")}
          onSent={() => turnId !== undefined && openWhole()}
        />
      </div>
      {search.panel.length > 0 && <SessionPanel tenantId={tenantId} view={view} onClose={() => showPanel(false)} />}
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
}: {
  tenantId: string;
  sessionId: string;
  turnId?: string;
  search: z.infer<typeof SessionViewSearchSchema>;
}) => {
  const view = useSessionView(tenantId, sessionId);
  const catalog = useHarnessCatalog(tenantId, Number.POSITIVE_INFINITY);
  const filters = useSearch({ from: LIST_ROUTE });
  const {
    crew: [crewId],
    crewWork: [crewWork],
  } = search;
  const back =
    crewId === undefined ? (
      <BackLink back="Sessions" link={<Link to={LIST_ROUTE} params={{ tenantId }} search={filters} />} />
    ) : (
      <BackLink
        back="Crew"
        link={<Link to="/t/$tenantId/crews/$crewId" params={{ tenantId, crewId }} hash={crewWork} />}
      />
    );
  const failed = [view, catalog].find((read) => read.isError && read.data === undefined);
  if (failed !== undefined) {
    return (
      <div className="grid gap-3 px-4 pt-3 md:px-8 md:pt-6">
        {back}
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
        {back}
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
      refresh={view}
      turnId={turnId}
      compactable={compactable}
      search={search}
    />
  );
};
