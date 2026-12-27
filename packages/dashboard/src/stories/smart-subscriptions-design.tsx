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
import type { SessionView, TumpelApi } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { ProblemBlock } from "../components/problem-block";
import { Skeleton } from "../components/ui/skeleton";
import { createQueryClient, createSignedOutStore, DashboardProvider } from "../context";
import { useOwner } from "../queries";
import { parseSearch, stringifySearch } from "../router";
import { ForemanWakeSettings } from "../screens/foreman-wake-settings";
import { ConditionsSection, type EventsRead, NewsSection, type TurnLink } from "../screens/session-conditions";
import { PickSession, SessionDetailScreen } from "../screens/session-detail";
import { SessionsScreen } from "../screens/sessions-list";
import { SettingsScreen } from "../screens/settings";
import { SessionsSearchSchema, SessionViewSearchSchema } from "../sessions-search";
import { AppShell } from "../shell/app-shell";
import type { ListedEvent } from "../wake-events";
import { fakeAuth, memberWhoami, NOW, TENANT_ID, tenantPath, unreachable } from "./harness";
import { designApi } from "./session-page-fakes";
import { ARBITERS, BUILT_IN, SMART, SMART_SESSIONS, WAKING_TRIGGER } from "./smart-subscriptions-fixtures";

export interface SmartSubscriptionsDesignProps {
  path: string;
  member?: boolean;
  listed?: ListedEvent[];
  read?: "Ready" | "Loading" | "Failed";
  saveFails?: boolean;
}

type Settings = Required<SmartSubscriptionsDesignProps>;

const failure = unreachable("The read");

const Wakes = ({ listed, read, saveFails }: Settings) => {
  const owner = useOwner(TENANT_ID);
  const [events, setEvents] = useState(listed);
  const [reached, setReached] = useState(read !== "Failed");
  if (read === "Loading") return <Skeleton aria-busy className="h-96 w-full max-w-2xl" />;
  if (!reached) return <ProblemBlock error={failure} onRetry={() => setReached(true)} />;
  return (
    <ForemanWakeSettings
      events={events}
      isOwner={owner}
      onSave={async (next) => {
        if (saveFails) throw unreachable("The save");
        setEvents(next);
      }}
    />
  );
};

const eventsRead = (read: Settings["read"], sessionId: string): EventsRead => ({
  data: read === "Ready" ? (SMART[sessionId]?.events ?? []) : undefined,
  error: read === "Failed" ? failure : null,
  refetch: () => undefined,
});

const NotInThisDesign = () => (
  <EmptyState
    title="This page is not part of the design"
    detail="Open Sessions or Settings to go back to it."
    action={null}
  />
);

const designRouter = (settings: Settings) => {
  const slots = {
    conditions: ({ session: { sessionId } }: SessionView, turnLink: TurnLink) => (
      <ConditionsSection
        tenantId={TENANT_ID}
        subscriptions={SMART[sessionId]?.subscriptions ?? []}
        events={eventsRead(settings.read, sessionId)}
        turnLink={turnLink}
      />
    ),
    news: ({ session: { sessionId } }: SessionView, turnLink: TurnLink) => (
      <NewsSection tenantId={TENANT_ID} events={eventsRead(settings.read, sessionId)} turnLink={turnLink} />
    ),
  };
  const root = createRootRoute({ component: Outlet });
  const tenant = createRoute({ getParentRoute: () => root, path: "/t/$tenantId", component: AppShell });
  const wakes = createRoute({
    getParentRoute: () => tenant,
    path: "/settings",
    component: () => <SettingsScreen wakes={<Wakes {...settings} />} />,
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
    component: () => <SessionDetailScreen {...session.useParams()} search={session.useSearch()} slots={slots} />,
  });
  const turn = createRoute({
    getParentRoute: () => sessions,
    path: "/$sessionId/turns/$turnId",
    validateSearch: SessionViewSearchSchema,
    component: () => <SessionDetailScreen {...turn.useParams()} search={turn.useSearch()} slots={slots} />,
  });
  const other = createRoute({ getParentRoute: () => tenant, path: "/$", component: NotInThisDesign });
  return createRouter({
    routeTree: root.addChildren([tenant.addChildren([wakes, sessions.addChildren([pick, session, turn]), other])]),
    history: createMemoryHistory({ initialEntries: [tenantPath(settings.path)] }),
    parseSearch,
    stringifySearch,
  });
};

export const SmartSubscriptionsDesign = ({
  path,
  member = false,
  listed = BUILT_IN,
  read = "Ready",
  saveFails = false,
}: SmartSubscriptionsDesignProps) => {
  const [state] = useState(() => {
    const signedOut = createSignedOutStore();
    const offset = NOW - Date.now();
    const fakes = designApi(SMART_SESSIONS, {
      listArbiters: async () => ARBITERS,
      listTriggers: async () => [WAKING_TRIGGER],
      ...(member && { whoami: memberWhoami }),
    });
    const api: TumpelApi = {
      ...fakes,
      getSessionView: async (sessionId) => {
        const view = await fakes.getSessionView(sessionId);
        const items = sessionId === WAKING_TRIGGER.sessionId ? [WAKING_TRIGGER] : [];
        return { ...view, triggers: { items, nextCursor: null } };
      },
    };
    return {
      router: designRouter({ path, member, listed, read, saveFails }),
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
