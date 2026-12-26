import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import { ProblemBlock } from "./problem-block";
import { Button } from "./ui/button";

export const ListPagination = ({
  list,
  label = "Load more",
}: {
  list: UseInfiniteQueryResult<unknown>;
  label?: string;
}) => {
  const loadMore = (): void => void list.fetchNextPage({ cancelRefetch: false });
  if (list.isFetchNextPageError) return <ProblemBlock error={list.error} onRetry={loadMore} />;
  if (!list.hasNextPage) return null;
  return (
    <div>
      <Button variant="outline" size="sm" disabled={list.isFetching} onClick={loadMore}>
        {list.isFetchingNextPage ? "Loading..." : label}
      </Button>
    </div>
  );
};
