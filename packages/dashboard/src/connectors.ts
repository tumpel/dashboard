import { queryOptions } from "@tanstack/react-query";
import type { Connector, ConnectorStatus, TumpelApi } from "./api/port";

export const AUTHORIZATION_READ_MS = 3000;
const CALLBACK_GRACE_MS = 30_000;

export interface PendingAuthorization {
  connectorId: string;
  before: ConnectorStatus;
  authorizeUrl: string;
  callbackDueAt: string;
}

const stampOf = (status: ConnectorStatus): string => {
  if (status.state === "Connected") return status.connectedAt;
  if (status.state === "AuthorizationFailed") return status.failedAt;
  if (status.state === "Disconnected") return status.disconnectedAt;
  return "";
};

export const authorizationSettled = (pending: PendingAuthorization, status: ConnectorStatus): boolean =>
  (status.state === "Connected" || status.state === "AuthorizationFailed") &&
  (status.state !== pending.before.state || stampOf(status) !== stampOf(pending.before));

export const stillAwaiting = (pending: PendingAuthorization, now: number): boolean =>
  now < Date.parse(pending.callbackDueAt) + CALLBACK_GRACE_MS;

export const connectorsKey = (tenantId: string) => [tenantId, "connectors"] as const;

export const authorizationWaitOptions = (
  api: Pick<TumpelApi, "listConnectors">,
  tenantId: string,
  awaiting: PendingAuthorization | null,
) =>
  queryOptions({
    queryKey: [...connectorsKey(tenantId), "awaiting", awaiting?.callbackDueAt],
    queryFn: () => api.listConnectors(),
    enabled: awaiting !== null,
    refetchInterval: ({ state }) =>
      state.status !== "error" && awaiting !== null && stillAwaiting(awaiting, Date.now())
        ? AUTHORIZATION_READ_MS
        : false,
    refetchOnWindowFocus: ({ state }) => (state.status !== "error" && awaiting !== null ? "always" : false),
  });

export const catalogOf = (connector: Connector): readonly string[] => {
  const { webhook } = connector;
  if (webhook === undefined || webhook.state === "Unrecognised") return [];
  return webhook.events;
};
