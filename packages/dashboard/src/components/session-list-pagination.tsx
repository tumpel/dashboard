import type { useSessions } from "../queries";
import { ProblemBlock } from "./problem-block";
import { Button } from "./ui/button";

export const SessionListPagination = ({ sessions }: { sessions: ReturnType<typeof useSessions> }) => {
  const loadMore = (): void => void sessions.fetchNextPage({ cancelRefetch: false });
  if (sessions.isFetchNextPageError) return <ProblemBlock error={sessions.error} onRetry={loadMore} />;
  if (!sessions.hasNextPage) return null;
  return (
    <div>
      <Button variant="ghost" size="sm" disabled={sessions.isFetching} onClick={loadMore}>
        {sessions.isFetchingNextPage ? "Loading..." : "Show more sessions"}
      </Button>
    </div>
  );
};
