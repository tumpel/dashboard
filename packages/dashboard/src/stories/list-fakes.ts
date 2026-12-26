import type { ListPage, TumpelApi } from "../api/port";
import { soonestExpiry } from "../fleet.ts";
import { isSchedule } from "../triggers.ts";

interface FakeListQuery {
  search?: string | undefined;
  order?: string | undefined;
  limit?: number | undefined;
  after?: string | undefined;
  state?: string | undefined;
}

const ORDER_FIELDS: Record<string, string> = {
  Name: "name",
  Email: "email",
  Harness: "harness",
  Created: "createdAt",
  Updated: "updatedAt",
  LastUsed: "lastUsedAt",
  Expires: "expiresAt",
  State: "state",
  LastReport: "heardAt",
  Role: "role",
  Provider: "provider",
  Model: "model",
  Repository: "repository",
  Branch: "branch",
  AutomaticBuilds: "automaticBuilds",
  Status: "status",
  NewestPrebuild: "newestPrebuild",
  NextRun: "nextRun",
  LastRun: "lastRun",
};

const SEARCH_FIELDS = ["name", "email", "harness", "url", "model", "repository"];

const compare = (left: unknown, right: unknown, sign: 1 | -1): number => {
  if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
  return sign * String(left).localeCompare(String(right), "en", { numeric: true });
};

export const fakePage =
  <T extends object>(read: () => Promise<T[]>, derived: Record<string, (row: T) => unknown> = {}) =>
  async ({ search = "", order = "", limit = 100, after, state }: FakeListQuery): Promise<ListPage<T>> => {
    const fieldsOf = (row: T) => new Map<string, unknown>(Object.entries(row));
    const field = ORDER_FIELDS[order.replace(/(A|De)scending$/, "")] ?? "";
    const sortValue = derived[field] ?? ((row: T) => fieldsOf(row).get(field));
    const matching = (await read())
      .filter((row) => state === undefined || fieldsOf(row).get("state") === state)
      .filter((row) =>
        SEARCH_FIELDS.map((key) => fieldsOf(row).get(key) ?? "")
          .join("\n")
          .toLowerCase()
          .includes(search.toLowerCase()),
      );
    const valued = await Promise.all(matching.map(async (row) => ({ row, value: await sortValue(row) })));
    const rows = valued
      .sort((left, right) => compare(left.value, right.value, order.endsWith("Descending") ? -1 : 1))
      .map(({ row }) => row);
    const start = Number(after ?? 0);
    return {
      items: rows.slice(start, start + limit),
      nextCursor: start + limit < rows.length ? String(start + limit) : null,
    };
  };

export type FakePages =
  | "listHostPage"
  | "listPrebuildConfigurationPage"
  | "listPersonaPage"
  | "listHarnessPage"
  | "listArbiterPage"
  | "listSecretSetPage"
  | "listMemberPage"
  | "listConnectorPage"
  | "listTriggerPage";

export const pageFakes = (api: Omit<TumpelApi, FakePages | "getSessionView">): Pick<TumpelApi, FakePages> => ({
  listHostPage: fakePage(api.listHosts),
  listPrebuildConfigurationPage: fakePage(() => api.listPrebuildConfigurations(), {
    status: ({ status }) => status.state,
    newestPrebuild: async ({ repository }) => (await api.newestPrebuild(repository))?.startedAt,
  }),
  listPersonaPage: fakePage(api.listPersonas),
  listHarnessPage: fakePage(api.listHarnessCatalog),
  listArbiterPage: fakePage(api.listArbiters),
  listSecretSetPage: fakePage(api.listSecretSets, { expiresAt: ({ keys }) => soonestExpiry(keys) }),
  listMemberPage: fakePage(api.listMembers),
  listConnectorPage: fakePage(api.listConnectors, { status: ({ status }) => status.state }),
  listTriggerPage: fakePage(api.listTriggers, {
    nextRun: (trigger) =>
      isSchedule(trigger) && trigger.source.state.kind === "Armed" ? trigger.source.state.nextRunAt : undefined,
    lastRun: (trigger) =>
      isSchedule(trigger) && trigger.source.lastRun.kind === "Ran" ? trigger.source.lastRun.firedAt : undefined,
  }),
});
