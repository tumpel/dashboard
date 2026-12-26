import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type ListPage, type ListQuery, useListSearch } from "./list-table";

export const PAGE_SIZE = 25;
const ANSWER_MS = 250;

export interface MadeUpList<T> {
  name: string;
  rows: readonly T[];
  text: (row: T) => string;
  orders: Record<string, (row: T) => string | number>;
  standardOrder?: string;
  state?: (row: T) => string;
}

const compare = (left: string | number, right: string | number): number =>
  typeof left === "number" && typeof right === "number"
    ? left - right
    : String(left).localeCompare(String(right), undefined, { sensitivity: "base" });

const answer = <T>(list: MadeUpList<T>, query: ListQuery): ListPage<T> => {
  const search = query.search.toLowerCase();
  const kept = list.rows.filter(
    (row) =>
      list.text(row).toLowerCase().includes(search) && (query.state === undefined || list.state?.(row) === query.state),
  );
  const order = query.order ?? list.standardOrder;
  const descending = order?.endsWith("Descending") === true;
  const read = order === undefined ? undefined : list.orders[order.replace(/(As|Des)cending$/, "")];
  if (read !== undefined) kept.sort((left, right) => compare(read(left), read(right)) * (descending ? -1 : 1));
  const start = Number(query.after ?? 0);
  const end = start + PAGE_SIZE;
  return { items: kept.slice(start, end), nextCursor: end < kept.length ? String(end) : null };
};

export const useMadeUpList = <T>(list: MadeUpList<T>) => {
  const { query } = useListSearch();
  const result = useQuery({
    queryKey: ["design", list.name, query],
    queryFn: () =>
      new Promise<ListPage<T>>((resolve) => {
        setTimeout(() => resolve(answer(list, query)), ANSWER_MS);
      }),
    placeholderData: keepPreviousData,
  });
  return { page: result.data, refreshing: result.isPlaceholderData, pageSize: PAGE_SIZE };
};
