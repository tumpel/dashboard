import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { useState } from "react";
import { EmptyState } from "../components/empty-state";
import { createQueryClient, createSignedOutStore, DashboardProvider } from "../context";
import { MetricsSearchSchema } from "../metrics-search";
import { parseSearch, StartSearchSchema, stringifySearch } from "../router";
import { PickSession, SessionDetailScreen } from "../screens/session-detail";
import { SessionsScreen } from "../screens/sessions-list";
import { StartSessionScreen } from "../screens/start-session";
import { SessionsSearchSchema, SessionViewSearchSchema } from "../sessions-search";
import { AppShell } from "../shell/app-shell";
import { type MemoryApi, memoryApi } from "./box-memory-fixtures";
import { MemoryMetricsScreen } from "./box-memory-metrics";
import { MemorySection, ranOutAlert, StartMemoryField } from "./box-memory-parts";
import { fakeAuth, NOW, TENANT_ID, tenantPath } from "./harness";

const NotInThisDesign = () => (
  <EmptyState title="This page is not part of the design" detail="Open Sessions to go back to it." action={null} />
);

const designRouter = (path: string, api: MemoryApi, typedMemory: string | undefined) => {
  const slots = {
    alert: ranOutAlert,
    section: (view: Parameters<typeof MemorySection>[0]["view"]) => <MemorySection api={api} view={view} />,
  };
  const root = createRootRoute({ component: Outlet });
  const tenant = createRoute({ getParentRoute: () => root, path: "/t/$tenantId", component: AppShell });
  const start = createRoute({
    getParentRoute: () => tenant,
    path: "/sessions/new",
    validateSearch: StartSearchSchema,
    component: () => (
      <StartSessionScreen
        memory={(persona) => <StartMemoryField persona={persona} initial={typedMemory} onPick={api.startWith} />}
      />
    ),
  });
  const sessions = createRoute({
    getParentRoute: () => tenant,
    path: "/sessions",
    validateSearch: SessionsSearchSchema,
    component: SessionsScreen,
  });
  const pick = createRoute({
    getParentRoute: () => sessions,
    path: "/",
    component: () => <PickSession tenantId={pick.useParams().tenantId} />,
  });
  const session = createRoute({
    getParentRoute: () => sessions,
    path: "/$sessionId",
    validateSearch: SessionViewSearchSchema,
    component: () => <SessionDetailScreen {...session.useParams()} search={session.useSearch()} memory={slots} />,
  });
  const turn = createRoute({
    getParentRoute: () => sessions,
    path: "/$sessionId/turns/$turnId",
    validateSearch: SessionViewSearchSchema,
    component: () => <SessionDetailScreen {...turn.useParams()} search={turn.useSearch()} memory={slots} />,
  });
  const metrics = createRoute({
    getParentRoute: () => tenant,
    path: "/metrics/memory",
    validateSearch: MetricsSearchSchema,
    component: () => <MemoryMetricsScreen tenantId={TENANT_ID} search={metrics.useSearch()} />,
  });
  const other = createRoute({ getParentRoute: () => tenant, path: "/$", component: NotInThisDesign });
  return createRouter({
    routeTree: root.addChildren([
      tenant.addChildren([start, sessions.addChildren([pick, session, turn]), metrics, other]),
    ]),
    history: createMemoryHistory({ initialEntries: [tenantPath(path)] }),
    parseSearch,
    stringifySearch,
  });
};

export const BoxMemoryDesign = ({ path, typedMemory }: { path: string; typedMemory?: string }) => {
  const [state] = useState(() => {
    const signedOut = createSignedOutStore();
    const offset = NOW - Date.now();
    const api = memoryApi();
    return {
      router: designRouter(path, api, typedMemory),
      queryClient: createQueryClient(signedOut),
      context: {
        signedOut,
        ports: {
          apiFor: () => api,
          apiOrigin: "https://api.example.com",
          auth: fakeAuth(),
          reportIssueUrl: "https://github.com/tumpel/dashboard/issues/new",
          now: () => Date.now() + offset,
        },
      },
    };
  });
  return (
    <DashboardProvider value={state.context}>
      <QueryClientProvider client={state.queryClient}>
        <RouterProvider router={state.router} />
      </QueryClientProvider>
    </DashboardProvider>
  );
};
