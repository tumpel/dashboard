import { Link } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import type { Arbiter, Connector, TriggerSummary } from "../api/port";
import { DELETED_PERSONA, repositoryLabel } from "../fleet";
import { cn } from "../lib";
import { useSharedHosts, useSharedPersonas, useSharedTriggers } from "../queries";
import { filterParts, sourceLabel } from "../triggers";
import { Skeleton } from "./ui/skeleton";

export const TEXT_LINK = "text-primary underline-offset-4 hover:underline";
const NAME_LINK = cn(TEXT_LINK, "wrap-anywhere");

const NameSkeleton = () => <Skeleton className="inline-block h-4 w-20 align-middle" />;

export const PersonaLink = ({ tenantId, personaId }: { tenantId: string; personaId: string }) => {
  const personas = useSharedPersonas(tenantId, personaId);
  if (personas.isPending) return <NameSkeleton />;
  const persona = personas.data?.find((each) => each.personaId === personaId);
  if (personas.data !== undefined && persona === undefined) return DELETED_PERSONA;
  return (
    <Link
      to="/t/$tenantId/personas/$personaId"
      params={{ tenantId, personaId }}
      search={{ file: [] }}
      className={NAME_LINK}
    >
      {persona?.name ?? personaId}
    </Link>
  );
};

export const PersonaLinks = ({ tenantId, personaIds }: { tenantId: string; personaIds: readonly string[] }) =>
  [...new Set(personaIds)].map((personaId, index) => (
    <Fragment key={personaId}>
      {index > 0 && ", "}
      <PersonaLink tenantId={tenantId} personaId={personaId} />
    </Fragment>
  ));

export const HostLink = ({ tenantId, hostId }: { tenantId: string; hostId: string }) => {
  const hosts = useSharedHosts(tenantId, hostId);
  if (hosts.isPending) return <NameSkeleton />;
  const host = hosts.data?.find((each) => each.hostId === hostId);
  if (hosts.data !== undefined && host === undefined) return "Removed host";
  return (
    <Link to="/t/$tenantId/hosts/$hostId" params={{ tenantId, hostId }} className={NAME_LINK}>
      {host?.name ?? hostId}
    </Link>
  );
};

export const TriggerLink = ({ tenantId, triggerId }: { tenantId: string; triggerId: string }) => {
  const triggers = useSharedTriggers(tenantId, triggerId);
  if (triggers.isPending) return <NameSkeleton />;
  const trigger = triggers.data?.find((each) => each.triggerId === triggerId);
  if (triggers.data !== undefined && trigger === undefined) return "Deleted trigger";
  return (
    <Link to="/t/$tenantId/triggers/$triggerId" params={{ tenantId, triggerId }} className={NAME_LINK}>
      Trigger {trigger?.name ?? triggerId}
    </Link>
  );
};

export const SessionLink = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => (
  <Link
    to="/t/$tenantId/sessions/$sessionId"
    params={{ tenantId, sessionId }}
    className={cn(TEXT_LINK, "font-mono text-xs break-all")}
  >
    {sessionId}
  </Link>
);

export const SecretSetLink = ({
  tenantId,
  secretSet: { secretSetId, name },
}: {
  tenantId: string;
  secretSet: { secretSetId: string; name: string };
}) => (
  <Link to="/t/$tenantId/secrets/$secretSetId" params={{ tenantId, secretSetId }} className={NAME_LINK}>
    {name}
  </Link>
);

export const SecretSetLinks = ({
  tenantId,
  secretSets,
}: {
  tenantId: string;
  secretSets: readonly { secretSetId: string; name: string }[];
}) =>
  secretSets.map((secretSet, index) => (
    <Fragment key={secretSet.secretSetId}>
      {index > 0 && ", "}
      <SecretSetLink tenantId={tenantId} secretSet={secretSet} />
    </Fragment>
  ));

export const ArbiterLink = ({
  tenantId,
  arbiterId,
  arbiters,
}: {
  tenantId: string;
  arbiterId: string;
  arbiters: readonly Arbiter[];
}) => (
  <Link
    to="/t/$tenantId/harnesses/arbiters"
    params={{ tenantId }}
    search={{ arbiter: [arbiterId] }}
    className={NAME_LINK}
  >
    {arbiters.find((arbiter) => arbiter.arbiterId === arbiterId)?.name ?? arbiterId}
  </Link>
);

export const HarnessLink = ({ tenantId, children }: { tenantId: string; children: ReactNode }) => (
  <Link to="/t/$tenantId/harnesses" params={{ tenantId }} className={TEXT_LINK}>
    {children}
  </Link>
);

export const DimensionValue = ({
  tenantId,
  dimension,
  value,
}: {
  tenantId: string;
  dimension: string;
  value: string;
}) => {
  if (dimension === "hostId") return <HostLink tenantId={tenantId} hostId={value} />;
  if (dimension === "harness") return <HarnessLink tenantId={tenantId}>{value}</HarnessLink>;
  return value;
};

export const TriggerSourceLabel = ({
  tenantId,
  source,
  connectors,
}: {
  tenantId: string;
  source: TriggerSummary["source"];
  connectors: readonly Connector[];
}) => {
  const label = sourceLabel(source, connectors);
  if (source.kind !== "Connector") return label;
  return (
    <Link to="/t/$tenantId/connectors" params={{ tenantId }} className={NAME_LINK}>
      {label}
    </Link>
  );
};

const GitHubLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className={NAME_LINK}>
    {children}
    <ExternalLinkIcon className="ml-1 inline size-3.5 shrink-0 align-[-0.125em]" aria-hidden />
  </a>
);

export const RepositoryLink = ({ repository }: { repository: string }) => (
  <GitHubLink href={repository}>{repositoryLabel(repository)}</GitHubLink>
);

export const TriggerFilter = ({ source }: { source: TriggerSummary["source"] }) =>
  filterParts(source).map((part, index) => (
    <Fragment key={part.kind === "Text" ? part.text : part.names.join()}>
      {index > 0 && " · "}
      {part.kind === "Text"
        ? part.text
        : part.names.map((name, position) => (
            <Fragment key={name}>
              {position > 0 && " or "}
              <RepositoryLink repository={`https://github.com/${name}`} />
            </Fragment>
          ))}
    </Fragment>
  ));

const repositoryPage = (repository: string, path: string): string =>
  `${repository.replace(/\/$/, "").replace(/\.git$/, "")}/${path}`;

export const BranchLink = ({ repository, branch }: { repository: string; branch: string }) => (
  <GitHubLink href={repositoryPage(repository, `tree/${branch.split("/").map(encodeURIComponent).join("/")}`)}>
    {branch}
  </GitHubLink>
);

export const CommitLink = ({ repository, sha }: { repository: string; sha: string }) => (
  <GitHubLink href={repositoryPage(repository, `commit/${sha}`)}>{sha.slice(0, 7)}</GitHubLink>
);
