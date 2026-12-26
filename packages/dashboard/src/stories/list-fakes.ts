import type { ListPage, TumpelApi } from "../api/port";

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
};

const SEARCH_FIELDS = ["name", "email", "harness", "url", "model", "repository"];

export const fakePage =
  <T extends object>(read: () => Promise<T[]>) =>
  async ({ search = "", order = "", limit = 100, after, state }: FakeListQuery): Promise<ListPage<T>> => {
    const fieldsOf = (row: T) => new Map<string, unknown>(Object.entries(row));
    const field = ORDER_FIELDS[order.replace(/(A|De)scending$/, "")] ?? "";
    const sign = order.endsWith("Descending") ? -1 : 1;
    const rows = (await read())
      .filter((row) => state === undefined || fieldsOf(row).get("state") === state)
      .filter((row) =>
        SEARCH_FIELDS.map((key) => fieldsOf(row).get(key) ?? "")
          .join("\n")
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
      .sort(
        (left, right) =>
          sign *
          String(fieldsOf(left).get(field)).localeCompare(String(fieldsOf(right).get(field)), "en", { numeric: true }),
      );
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
  listPrebuildConfigurationPage: fakePage(() => api.listPrebuildConfigurations()),
  listPersonaPage: fakePage(api.listPersonas),
  listHarnessPage: fakePage(api.listHarnessCatalog),
  listArbiterPage: fakePage(api.listArbiters),
  listSecretSetPage: fakePage(api.listSecretSets),
  listMemberPage: fakePage(api.listMembers),
  listConnectorPage: fakePage(api.listConnectors),
  listTriggerPage: fakePage(api.listTriggers),
});
