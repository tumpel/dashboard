import type { QueryClient } from "@tanstack/react-query";

export const READ_WINDOW_MS = 1_000;
export const READ_BUDGET_PER_WINDOW = 2;

export interface ReadBudget {
  hasRoom(now: number): boolean;
  spend(now: number): void;
  waitMs(now: number): number;
}

const budgets = new WeakMap<QueryClient, ReadBudget>();

export const readBudgetFor = (client: QueryClient): ReadBudget => {
  const existing = budgets.get(client);
  if (existing !== undefined) return existing;
  const readTimes: number[] = [];
  const budget: ReadBudget = {
    hasRoom: (now: number): boolean => {
      while (readTimes.length > 0 && now - (readTimes[0] ?? now) >= READ_WINDOW_MS) readTimes.shift();
      return readTimes.length < READ_BUDGET_PER_WINDOW;
    },
    spend: (now: number): void => {
      readTimes.push(now);
    },
    waitMs: (now: number): number => Math.max(0, (readTimes[0] ?? now) + READ_WINDOW_MS - now),
  };
  budgets.set(client, budget);
  return budget;
};
