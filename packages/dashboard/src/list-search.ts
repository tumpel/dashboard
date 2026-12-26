import { type QueryKey, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { z } from "zod";
import type { ListPage } from "./api/port.ts";

export const LIST_PAGE_SIZE = 25;

export type SortDirection = "ascending" | "descending";

export interface ColumnSort<Order extends string = string> {
  ascending: Order;
  descending: Order;
  first: SortDirection;
  labels: Record<SortDirection, string>;
}

export type SortValue = string | number | undefined;

export interface BrowserSort<T> extends ColumnSort {
  value: (row: T) => SortValue;
}

type SortOf<Key extends string> = ColumnSort<`${Key}Ascending` | `${Key}Descending`>;

export const byText = <Key extends string>(key: Key, label: string): SortOf<Key> => ({
  ascending: `${key}Ascending`,
  descending: `${key}Descending`,
  first: "ascending",
  labels: { ascending: `${label}, A to Z`, descending: `${label}, Z to A` },
});

export const byTime = <Key extends string>(key: Key, label: string): SortOf<Key> => ({
  ascending: `${key}Ascending`,
  descending: `${key}Descending`,
  first: "descending",
  labels: { ascending: `${label}, oldest first`, descending: `${label}, newest first` },
});

export const bySoonest = <Key extends string>(key: Key, label: string): SortOf<Key> => ({
  ascending: `${key}Ascending`,
  descending: `${key}Descending`,
  first: "ascending",
  labels: { ascending: `${label}, soonest first`, descending: `${label}, latest first` },
});

export const byAmount = <Key extends string>(key: Key, label: string): SortOf<Key> => ({
  ascending: `${key}Ascending`,
  descending: `${key}Descending`,
  first: "descending",
  labels: { ascending: `${label}, lowest first`, descending: `${label}, highest first` },
});

export const orderAfter = (sort: ColumnSort, order: string, standardOrder: string): string => {
  const other = sort.first === "ascending" ? sort.descending : sort.ascending;
  if (order === sort[sort.first]) return other;
  return order === other ? standardOrder : sort[sort.first];
};

const textsSchema = z.array(z.string()).catch([]);

interface ListParameters {
  q: string[];
  order: string[];
  after: string[];
  state: string[];
}

export const useListSearch = <Order extends string>(
  sorts: Record<string, ColumnSort<Order>>,
  standardOrder: NoInfer<Order>,
  prefix = "",
) => {
  const address: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const textsOf = (name: keyof ListParameters): string[] => textsSchema.parse(address[`${prefix}${name}`]);
  const search = textsOf("q")[0] ?? "";
  const asked = textsOf("order")[0];
  const order =
    Object.values(sorts)
      .flatMap((sort) => [sort.ascending, sort.descending])
      .find((known) => known === asked) ?? standardOrder;
  const pages = textsOf("after");
  const after = pages.at(-1);
  const state = textsOf("state")[0];
  return {
    sorts,
    standardOrder,
    search,
    order,
    pages,
    state,
    narrowed: search !== "" || state !== undefined || after !== undefined,
    query: {
      order,
      limit: LIST_PAGE_SIZE,
      withTotal: true,
      ...(search === "" ? {} : { search }),
      ...(after === undefined ? {} : { after }),
    },
    change: (patch: Partial<ListParameters>, replace = false): void => {
      const changed = Object.entries({ after: [], ...patch }).map(([name, texts]) => [`${prefix}${name}`, texts]);
      void navigate({
        to: ".",
        search: (shown) => ({ ...shown, ...Object.fromEntries(changed) }),
        replace,
        resetScroll: false,
      });
    },
  };
};

export type ListSearch = Omit<ReturnType<typeof useListSearch<string>>, "query">;

export interface TablePage<T> extends ListPage<T> {
  before: number;
}

export const rangeText = ({ before, items, total }: TablePage<unknown>): string => {
  if (total === undefined) return `${before + 1} to ${before + items.length}`;
  const skipped = Math.min(before, total - items.length);
  return `${skipped + 1} to ${skipped + items.length} of ${total}`;
};

export const useListPage = <T, Query>(
  listKey: QueryKey,
  query: Query,
  read: (query: Query) => Promise<ListPage<T>>,
  list: Pick<ListSearch, "narrowed" | "pages">,
) => {
  const page = useQuery({
    queryKey: [...listKey, "page", query],
    queryFn: async (): Promise<TablePage<T>> => ({
      ...(await read(query)),
      before: list.pages.length * LIST_PAGE_SIZE,
    }),
    placeholderData: (shown: TablePage<T> | undefined, previous) =>
      previous?.queryKey[0] === listKey[0] ? shown : undefined,
  });
  return { ...page, isEmpty: page.data?.items.length === 0 && !page.isPlaceholderData && !list.narrowed };
};

const compare = (left: SortValue, right: SortValue, sign: 1 | -1): number => {
  if (left === right) return 0;
  if (left === undefined) return 1;
  if (right === undefined) return -1;
  if (typeof left === "number" && typeof right === "number") return sign * (left - right);
  return sign * String(left).localeCompare(String(right));
};

export const arrange = <T>(
  rows: readonly T[],
  { search, order }: Pick<ListSearch, "search" | "order">,
  sorts: Record<string, BrowserSort<T>>,
  textOf: (row: T) => string,
): TablePage<T> => {
  const sort = Object.values(sorts).find(({ ascending, descending }) => order === ascending || order === descending);
  if (sort === undefined) throw new Error(`No column sorts by ${order}.`);
  const sign = order === sort.ascending ? 1 : -1;
  return {
    items: rows
      .filter((row) => textOf(row).toLowerCase().includes(search.toLowerCase()))
      .sort((left, right) => compare(sort.value(left), sort.value(right), sign)),
    nextCursor: null,
    before: 0,
  };
};
