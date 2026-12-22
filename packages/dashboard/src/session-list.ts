import { type InfiniteData, infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { SessionTagsSchema } from "@tumpel/schemas";
import type { SessionListQuery, SessionPage, TumpelApi } from "./api/port.ts";
import { refreshTurnsMissing } from "./transcript-queries.ts";

export type SessionListState = NonNullable<SessionListQuery["state"]>;

export interface SessionListFilterInput {
  state?: SessionListState | null;
  hostId?: string | null;
  triggerId?: string | null;
  personaId?: string | null;
  tag?: readonly string[] | null;
  search?: string | null;
}

export interface SessionListFilters {
  state: SessionListState | null;
  hostId: string | null;
  triggerId: string | null;
  personaId: string | null;
  tag: readonly string[];
  search: string | null;
}

const tagListSchema = SessionTagsSchema.shape.tags;

export const tagFilterCorrection = (tags: readonly string[]): string | null => {
  if (tagListSchema.safeParse([...tags]).success) return null;
  return "Tags start with a lowercase letter or digit, then use lowercase letters, digits and : . _ -, up to 63 characters, and at most 16 tags.";
};

export const appliedTags = (tags: readonly string[]): readonly string[] => {
  const unique = [...new Set(tags)];
  const valid = unique.filter((tag) => tagFilterCorrection([tag]) === null);
  return tagFilterCorrection(valid) === null ? valid : [];
};

export const sessionListFilters = (input: SessionListFilterInput = {}): SessionListFilters => ({
  state: input.state ?? null,
  hostId: input.hostId ?? null,
  triggerId: input.triggerId ?? null,
  personaId: input.personaId ?? null,
  tag: [...appliedTags(input.tag ?? [])].sort(),
  search: input.search ?? null,
});

export const sessionListKey = (tenantId: string) => [tenantId, "sessions", "list"] as const;

export const sessionKey = (tenantId: string, sessionId: string) => [tenantId, "sessions", sessionId] as const;

export const sessionOptions = (api: Pick<TumpelApi, "getSession">, tenantId: string, sessionId: string) =>
  queryOptions({
    queryKey: sessionKey(tenantId, sessionId),
    queryFn: async ({ client }) => {
      const session = await api.getSession(sessionId);
      refreshTurnsMissing(client, tenantId, session);
      return session;
    },
  });

const filtersKey = (tenantId: string, filters: SessionListFilters) => [...sessionListKey(tenantId), filters] as const;

export const sessionListOptions = (
  api: Pick<TumpelApi, "listSessions">,
  tenantId: string,
  input: SessionListFilterInput = {},
) => {
  const filters = sessionListFilters(input);
  return infiniteQueryOptions({
    queryKey: filtersKey(tenantId, filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.listSessions({
        ...(filters.state === null ? {} : { state: filters.state }),
        ...(filters.hostId === null ? {} : { hostId: filters.hostId }),
        ...(filters.triggerId === null ? {} : { triggerId: filters.triggerId }),
        ...(filters.personaId === null ? {} : { personaId: filters.personaId }),
        ...(filters.tag.length === 0 ? {} : { tag: [...filters.tag] }),
        ...(filters.search === null ? {} : { search: filters.search }),
        ...(pageParam === undefined ? {} : { after: pageParam }),
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    select: (data: InfiniteData<SessionPage>) => data.pages.flatMap((page) => page.items),
  });
};
