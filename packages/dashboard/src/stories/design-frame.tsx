import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { type ComponentType, type ReactNode, useState } from "react";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { createQueryClient, createSignedOutStore, DashboardProvider } from "../context";
import { AppShell } from "../shell/app-shell";
import { fakeApi, fakeAuth, tenantPath } from "./harness";

const NotInThisDesign = () => (
  <Empty>
    <EmptyHeader>
      <EmptyTitle>This page is not part of the design</EmptyTitle>
      <EmptyDescription>Use the side bar to go back to the page under review.</EmptyDescription>
    </EmptyHeader>
  </Empty>
);

const FillMain = () => (
  <div className="-mx-4 -mt-5 -mb-28 h-[calc(100svh-3.5rem)] md:-mx-10 md:-mt-9">
    <Outlet />
  </div>
);

const designRouter = (path: string, pages: Record<string, ComponentType>, shell: () => ReactNode) => {
  const root = createRootRoute({ component: Outlet });
  const tenant = createRoute({ getParentRoute: () => root, path: "/t/$tenantId", component: shell });
  const fill = createRoute({ getParentRoute: () => tenant, id: "fill", component: FillMain });
  const routes = Object.entries({ "/$": NotInThisDesign, ...pages }).map(([page, component]) =>
    createRoute({ getParentRoute: () => fill, path: page, component }),
  );
  return createRouter({
    routeTree: root.addChildren([tenant.addChildren([fill.addChildren(routes)])]),
    history: createMemoryHistory({ initialEntries: [tenantPath(path)] }),
  });
};

export const DesignFrame = ({
  path,
  pages,
  shell = AppShell,
}: {
  path: string;
  pages: Record<string, ComponentType>;
  shell?: () => ReactNode;
}) => {
  const [state] = useState(() => {
    const signedOut = createSignedOutStore();
    return {
      router: designRouter(path, pages, shell),
      queryClient: createQueryClient(signedOut),
      context: {
        signedOut,
        ports: {
          apiFor: () => fakeApi(),
          apiOrigin: "https://api.example.com",
          auth: fakeAuth(),
          reportIssueUrl: "https://github.com/tumpel/dashboard/issues/new",
          now: Date.now,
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
