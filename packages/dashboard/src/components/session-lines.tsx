import type { SessionSummary } from "../api/port";
import { failureLabel, lastTurnFailed, relativeTime, repositoryLabel, sessionLabel } from "../fleet";
import { StateLabel } from "./state-label";
import { WorkItemLabel, workItemText } from "./work-item";

const isOnGitHub = (address: string | undefined): address is string =>
  address !== undefined && workItemText(address).kind === "GitHub";

export const SessionState = ({ session }: { session: SessionSummary }) =>
  lastTurnFailed(session) ? (
    <StateLabel state="Failed" text={failureLabel(session)} />
  ) : (
    <StateLabel state={session.state} />
  );

export const SessionLines = ({ session, now }: { session: SessionSummary; now: number }) => {
  const { origin, spineItem, repository } = session;
  const address = [spineItem, origin.kind === "Issue" ? origin.htmlUrl : undefined].find(isOnGitHub);
  return (
    <>
      <span className="flex w-full min-w-0 items-baseline gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 leading-snug font-label wrap-anywhere">
          {sessionLabel(session)}
        </span>
        <span className="shrink-0 text-xs text-faint">{relativeTime(session.updatedAt, now)}</span>
      </span>
      <span className="flex w-full min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <SessionState session={session} />
        {address === undefined ? (
          <span className="truncate">{repositoryLabel(repository)}</span>
        ) : (
          <WorkItemLabel address={address} />
        )}
      </span>
    </>
  );
};
