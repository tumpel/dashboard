import { queryOptions } from "@tanstack/react-query";
import type { TumpelApi } from "./api/port.ts";

export const secretSetKeys = {
  all: (tenantId: string) => [tenantId, "secretSets"] as const,
  detail: (tenantId: string, secretSetId: string) => [tenantId, "secretSets", secretSetId] as const,
};

export const secretSetsOptions = (api: Pick<TumpelApi, "listSecretSets">, tenantId: string) =>
  queryOptions({
    queryKey: secretSetKeys.all(tenantId),
    queryFn: () => api.listSecretSets(),
  });

export const secretSetOptions = (api: Pick<TumpelApi, "getSecretSet">, tenantId: string, secretSetId: string) =>
  queryOptions({
    queryKey: secretSetKeys.detail(tenantId, secretSetId),
    queryFn: () => api.getSecretSet(secretSetId),
  });
