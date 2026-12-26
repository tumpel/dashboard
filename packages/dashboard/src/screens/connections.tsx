import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { ConnectionSummary } from "../api/port";
import { GitHubInstallations } from "../components/github-installations";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { SecretSetLinks } from "../components/references";
import { ConnectionStateBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { type GitHubReturn, gitHubReturnOf, gitHubReturnUrl } from "../github-return";
import { useConnections, useGitHubConnection, useGitHubInstallations, useOwner, useSecretSets } from "../queries";
import { GitHubDisconnectDialog } from "./connection-dialogs";

const ConnectionCard = ({
  mark,
  name,
  state,
  action,
  children,
}: {
  mark: string;
  name: string;
  state: ConnectionSummary["state"];
  action: ReactNode;
  children: ReactNode;
}) => (
  <Card role="region" aria-label={name}>
    <CardHeader className="flex-wrap">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted text-[11px] font-semibold"
        >
          {mark}
        </span>
        <CardTitle>{name}</CardTitle>
        <ConnectionStateBadge state={state} />
      </div>
      {action}
    </CardHeader>
    <CardContent className="grid gap-1 text-sm">{children}</CardContent>
  </Card>
);

const CardSkeleton = () => (
  <Card aria-busy>
    <CardHeader>
      <Skeleton className="h-6 w-32" />
    </CardHeader>
    <CardContent className="grid gap-2">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
    </CardContent>
  </Card>
);

const OWNER_ONLY = "Only an Owner connects or disconnects services. Owners are listed under Members.";

const GitHubCard = ({
  tenantId,
  summary,
  owner,
  returned,
  onClear,
}: {
  tenantId: string;
  summary: ConnectionSummary;
  owner: boolean;
  returned: GitHubReturn;
  onClear: () => void;
}) => {
  const github = useGitHubConnection(tenantId);

  const action = () => {
    if (!owner || summary.state !== "NotConfigured" || github.data?.app.state !== "AppMissing") return null;
    return (
      <Button
        variant="outline"
        size="sm"
        className="max-sm:w-full"
        render={<a href={github.data.app.setupUrl} target="_blank" rel="noreferrer" />}
      >
        Open setup page
        <ExternalLinkIcon aria-hidden />
      </Button>
    );
  };

  const lines = () => {
    if (summary.state === "NotConfigured") {
      return (
        <>
          <p>This stage has no GitHub App yet. The stage operator creates it once.</p>
          <p className="text-muted-foreground">
            Setup page: /github/app/setup on the control plane{owner ? "." : ". Ask an Owner or the stage operator."}
          </p>
        </>
      );
    }
    return (
      <GitHubInstallations
        tenantId={tenantId}
        owner={owner}
        returned={returned}
        returnUrl={gitHubReturnUrl(`/t/${tenantId}/connections`)}
        onClear={onClear}
        disconnect
      />
    );
  };

  return (
    <div className="grid gap-3">
      {github.isError && <ProblemBlock error={github.error} onRetry={() => void github.refetch()} />}
      <ConnectionCard mark="GH" name="GitHub" state={summary.state} action={action()}>
        {lines()}
        {!owner && <p className="text-muted-foreground">{OWNER_ONLY}</p>}
      </ConnectionCard>
    </div>
  );
};

const OpenRouterCard = ({ tenantId, summary }: { tenantId: string; summary: ConnectionSummary }) => {
  const secretSets = useSecretSets(tenantId);
  const holders = secretSets.data?.filter((set) =>
    set.keys.some((key) => key.kind === "ApiKey" && key.provider === "OpenRouter"),
  );
  const known = summary.state !== "Unrecognised";
  const body = () => {
    if (!known) {
      return (
        <>
          <p>The service sent an OpenRouter state this version does not recognise.</p>
          <p className="text-muted-foreground">Reload the page; an update likely fixes it.</p>
        </>
      );
    }
    if (summary.state === "Connected") {
      return (
        <p>
          OPENROUTER_API_KEY in:{" "}
          {holders === undefined ? summary.account : <SecretSetLinks tenantId={tenantId} secretSets={holders} />}.
        </p>
      );
    }
    return <p>No secret set holds an OpenRouter key. Open a secret set and choose Connect OpenRouter.</p>;
  };
  const action = () => {
    if (!known) return null;
    return (
      <Button
        variant={summary.state === "Connected" ? "outline" : "default"}
        size="sm"
        className="max-sm:w-full"
        render={<Link to="/t/$tenantId/secrets" params={{ tenantId }} />}
      >
        {summary.state === "Connected" ? "Open secret sets" : "Connect from a secret set"}
      </Button>
    );
  };
  return (
    <ConnectionCard mark="OR" name="OpenRouter" state={summary.state} action={action()}>
      {body()}
      <p className="text-muted-foreground">
        OpenCode personas reach OpenRouter's models with the key of their secret set.
      </p>
    </ConnectionCard>
  );
};

export const ConnectionsScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/connections" });
  const search = useSearch({ from: "/t/$tenantId/connections" });
  const navigate = useNavigate();
  const returned = gitHubReturnOf(search);
  const clearReturn = () => void navigate({ to: ".", search: {}, replace: true });
  const connections = useConnections(tenantId);
  const installations = useGitHubInstallations(tenantId);
  const owner = useOwner(tenantId);
  const kind = (wanted: ConnectionSummary["kind"]) => connections.data?.find((row) => row.kind === wanted);
  const body = () => {
    if (connections.isPending) {
      return (
        <>
          <CardSkeleton />
          <CardSkeleton />
        </>
      );
    }
    if (connections.isError) {
      return <ProblemBlock error={connections.error} onRetry={() => void connections.refetch()} />;
    }
    const gitHub = kind("GitHub");
    const openRouter = kind("OpenRouter");
    return (
      <>
        {gitHub !== undefined && (
          <GitHubCard tenantId={tenantId} summary={gitHub} owner={owner} returned={returned} onClear={clearReturn} />
        )}
        {openRouter !== undefined && (
          <section className="grid gap-3" aria-labelledby="model-providers">
            <h2 id="model-providers" className="font-semibold">
              Model providers
            </h2>
            <OpenRouterCard tenantId={tenantId} summary={openRouter} />
          </section>
        )}
      </>
    );
  };
  return (
    <>
      <PageHeader title="Connections" />
      <div className="grid gap-6">{body()}</div>
      <GitHubDisconnectDialog tenantId={tenantId} installations={installations.data ?? []} />
    </>
  );
};
