import type { SessionSummary } from "../api/port";
import { relativeTime, repositoryLabel, sessionLabel } from "../fleet";
import { failureLabel } from "../turn-failure";
import { StateLabel } from "./state-label";
import { isGitHubItem, WorkItemLabel, workItemsOf } from "./work-item";

export const SessionState = ({ session }: { session: SessionSummary }) => {
  const failure = failureLabel(session);
  return failure === undefined ? <StateLabel state={session.state} /> : <StateLabel state="Failed" text={failure} />;
};

export const SessionLines = ({ session, now }: { session: SessionSummary; now: number }) => {
  const items = workItemsOf(session);
  const item = items.find(isGitHubItem) ?? items[0];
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
        {item === undefined ? (
          <span className="truncate">{repositoryLabel(session.repository)}</span>
        ) : (
          <WorkItemLabel address={item} />
        )}
      </span>
    </>
  );
};
