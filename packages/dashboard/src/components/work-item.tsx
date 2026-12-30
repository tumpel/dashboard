import { CircleDotIcon, ExternalLinkIcon, GitPullRequestIcon, SquareKanbanIcon } from "lucide-react";
import type { SessionSummary } from "../api/port";
import { cn } from "../lib";
import { TEXT_LINK } from "./references";

export const workItemsOf = ({ spineItem, origin }: Pick<SessionSummary, "spineItem" | "origin">): string[] => [
  ...new Set([spineItem, origin.kind === "Issue" ? origin.htmlUrl : undefined].filter((item) => item !== undefined)),
];

const GITHUB_ITEM = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(issues|pull)\/(\d+)(?:[/?#]|$)/;

type WorkItemText =
  | { kind: "GitHub"; repository: string; number: string; pull: boolean }
  | { kind: "Other"; host: string }
  | { kind: "Unreadable" };

const workItemText = (address: string): WorkItemText => {
  const [, repository, page, number] = GITHUB_ITEM.exec(address) ?? [];
  if (repository !== undefined && number !== undefined)
    return { kind: "GitHub", repository, number, pull: page === "pull" };
  const url = URL.parse(address);
  return url === null ? { kind: "Unreadable" } : { kind: "Other", host: url.host };
};

export const isGitHubItem = (address: string): boolean => workItemText(address).kind === "GitHub";

export const WorkItemLabel = ({ address, className }: { address: string; className?: string }) => {
  const item = workItemText(address);
  if (item.kind === "Unreadable") return <span className={cn("min-w-0 truncate", className)}>{address}</span>;
  if (item.kind === "Other") return <span className={cn("min-w-0 truncate", className)}>Work item on {item.host}</span>;
  return (
    <span className={cn("inline-flex min-w-0", className)}>
      <span className="truncate">{item.repository}</span>
      <span className="shrink-0 whitespace-pre"> #{item.number}</span>
    </span>
  );
};

const iconOf = (item: WorkItemText): typeof CircleDotIcon => {
  if (item.kind !== "GitHub") return SquareKanbanIcon;
  return item.pull ? GitPullRequestIcon : CircleDotIcon;
};

export const WorkItemLink = ({ address, className }: { address: string; className?: string }) => {
  const item = workItemText(address);
  if (item.kind === "Unreadable") return <WorkItemLabel address={address} className={className} />;
  const Icon = iconOf(item);
  return (
    <a
      href={address}
      target="_blank"
      rel="noreferrer"
      className={cn("inline-flex max-w-full min-w-0 items-center gap-1.5", TEXT_LINK, className)}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <WorkItemLabel address={address} />
      <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
    </a>
  );
};
