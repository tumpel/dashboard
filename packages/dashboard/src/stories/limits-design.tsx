import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { createQueryClient, createSignedOutStore, DashboardProvider } from "../context";
import { OverviewScreen } from "../screens/overview";
import { AppShell } from "../shell/app-shell";
import { fakeApi, fakeAuth, NOW, tenantPath } from "./harness";

const NotInThisDesign = () => (
  <EmptyState
    title="This page is not part of the design"
    detail="Open Overview or Settings to go back to it."
    action={null}
  />
);

const designRouter = (path: string, notice: ReactNode, cards: ReactNode) => {
  const root = createRootRoute({ component: Outlet });
  const tenant = createRoute({ getParentRoute: () => root, path: "/t/$tenantId", component: AppShell });
  const overview = createRoute({
    getParentRoute: () => tenant,
    path: "/overview",
    component: () => (
      <>
        <PageHeader title="Overview" actions={notice} />
        <div className="[&>:has(h1)]:hidden">
          <OverviewScreen />
        </div>
      </>
    ),
  });
  const settings = createRoute({
    getParentRoute: () => tenant,
    path: "/settings",
    component: () => (
      <>
        <PageHeader title="Settings" />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">{cards}</div>
      </>
    ),
  });
  const other = createRoute({ getParentRoute: () => tenant, path: "/$", component: NotInThisDesign });
  return createRouter({
    routeTree: root.addChildren([tenant.addChildren([overview, settings, other])]),
    history: createMemoryHistory({ initialEntries: [tenantPath(path)] }),
  });
};

export const LimitsDesign = ({ path, notice, cards }: { path: string; notice: ReactNode; cards: ReactNode }) => {
  const [state] = useState(() => {
    const signedOut = createSignedOutStore();
    const offset = NOW - Date.now();
    return {
      router: designRouter(path, notice, cards),
      queryClient: createQueryClient(signedOut),
      context: {
        signedOut,
        ports: {
          apiFor: () => fakeApi(),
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
