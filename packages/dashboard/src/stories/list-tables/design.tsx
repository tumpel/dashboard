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
import { EmptyState } from "../../components/empty-state";
import { createQueryClient, createSignedOutStore, DashboardProvider } from "../../context";
import { parseSearch, stringifySearch } from "../../router";
import { AppShell } from "../../shell/app-shell";
import { fakeApi, fakeAuth, NOW, tenantPath } from "../harness";
import { ListSearchSchema } from "./list-table";
import {
  ArbitersPage,
  ConnectorsPage,
  DevicesPage,
  HarnessesPage,
  HostsPage,
  InvitesPage,
  MembersPage,
  PersonasPage,
  PrebuildsPage,
  SecretSetPage,
  SecretSetsPage,
  TriggersPage,
} from "./pages";

const NotInThisDesign = () => (
  <EmptyState
    title="This page is not part of the design"
    detail="Open Personas, Triggers or Secret sets to go back to it."
    action={null}
  />
);

const PAGES = {
  "/personas": PersonasPage,
  "/secrets": SecretSetsPage,
  "/secrets/one": SecretSetPage,
  "/triggers": TriggersPage,
  "/hosts": HostsPage,
  "/connectors": ConnectorsPage,
  "/prebuilds": PrebuildsPage,
  "/members": MembersPage,
  "/members/invites": InvitesPage,
  "/account": DevicesPage,
  "/harnesses": HarnessesPage,
  "/harnesses/arbiters": ArbitersPage,
};

const designRouter = (path: string) => {
  const root = createRootRoute({ component: Outlet });
  const tenant = createRoute({ getParentRoute: () => root, path: "/t/$tenantId", component: AppShell });
  const pages = Object.entries(PAGES).map(([page, component]) =>
    createRoute({ getParentRoute: () => tenant, path: page, validateSearch: ListSearchSchema, component }),
  );
  const other = createRoute({ getParentRoute: () => tenant, path: "/$", component: NotInThisDesign });
  return createRouter({
    routeTree: root.addChildren([tenant.addChildren([...pages, other])]),
    history: createMemoryHistory({ initialEntries: [tenantPath(path)] }),
    parseSearch,
    stringifySearch,
  });
};

export const ListTablesDesign = ({ path }: { path: string }) => {
  const [state] = useState(() => {
    const signedOut = createSignedOutStore();
    const offset = NOW - Date.now();
    return {
      router: designRouter(path),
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
