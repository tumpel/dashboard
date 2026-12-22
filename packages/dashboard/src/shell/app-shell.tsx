import { Link, Outlet, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import {
  BlocksIcon,
  BotIcon,
  ChartLineIcon,
  CheckIcon,
  CircleUserIcon,
  GavelIcon,
  KeyRoundIcon,
  LayersIcon,
  LayoutDashboardIcon,
  MenuIcon,
  PackageIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlugIcon,
  PlusIcon,
  ServerIcon,
  SettingsIcon,
  TerminalIcon,
  UsersIcon,
  UsersRoundIcon,
  ZapIcon,
} from "lucide-react";
import { Fragment, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ApiFailure, type Failure, failureOf } from "../api/port";
import { updateNotice, wordingOf } from "../api/wording";
import { Logo, LogoMark } from "../components/logo";
import { ProblemBlock } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Toaster } from "../components/ui/sonner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { useDashboard, useSignedOut } from "../context";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { useLiveEvents, useTenants, useWhoami } from "../queries";
import { SwitchingNotice, type SwitchTarget, useSwitchTenant } from "./switch-tenant";

export const notifyUpdate = (unrecognised: unknown[]): void => {
  const wording = updateNotice(unrecognised);
  toast.warning(wording.title, { id: "update-notice", description: `${wording.detail} ${wording.fix}` });
};

const OVERVIEW = { to: "/t/$tenantId/overview", label: "Overview", icon: LayoutDashboardIcon } as const;
const METRICS = { to: "/t/$tenantId/metrics", label: "Metrics", icon: ChartLineIcon } as const;
const SESSIONS = { to: "/t/$tenantId/sessions", label: "Sessions", icon: TerminalIcon } as const;
const HOSTS = { to: "/t/$tenantId/hosts", label: "Hosts", icon: ServerIcon } as const;
const HARNESSES = { to: "/t/$tenantId/harnesses", label: "Harnesses", icon: LayersIcon } as const;
const ARBITERS = { to: "/t/$tenantId/harnesses/arbiters", label: "Arbiters", icon: GavelIcon } as const;
const PERSONAS = { to: "/t/$tenantId/personas", label: "Personas", icon: BotIcon } as const;
const CREWS = { to: "/t/$tenantId/personas/crews", label: "Crews", icon: UsersRoundIcon } as const;
const TRIGGERS = { to: "/t/$tenantId/triggers", label: "Triggers", icon: ZapIcon } as const;
const SECRETS = { to: "/t/$tenantId/secrets", label: "Secret sets", icon: KeyRoundIcon } as const;
const CONNECTIONS = { to: "/t/$tenantId/connections", label: "Connections", icon: PlugIcon } as const;
const CONNECTORS = { to: "/t/$tenantId/connectors", label: "Connectors", icon: BlocksIcon } as const;
const MEMBERS = { to: "/t/$tenantId/members", label: "Members", icon: UsersIcon } as const;
const PREBUILDS = { to: "/t/$tenantId/prebuilds", label: "Prebuilds", icon: PackageIcon } as const;
const SETTINGS = { to: "/t/$tenantId/settings", label: "Settings", icon: SettingsIcon } as const;
const ACCOUNT = { to: "/t/$tenantId/account", label: "Account", icon: CircleUserIcon } as const;

const SECTIONS = [
  OVERVIEW,
  SESSIONS,
  HOSTS,
  METRICS,
  { ...HARNESSES, children: [ARBITERS] },
  { ...PERSONAS, children: [CREWS] },
  TRIGGERS,
  SECRETS,
  CONNECTIONS,
  CONNECTORS,
  MEMBERS,
  PREBUILDS,
  SETTINGS,
] as const;
const MORE_SECTIONS = [
  METRICS,
  { ...PERSONAS, children: [CREWS] },
  TRIGGERS,
  { ...HARNESSES, children: [ARBITERS] },
  SECRETS,
  CONNECTIONS,
  CONNECTORS,
  MEMBERS,
  PREBUILDS,
  SETTINGS,
  ACCOUNT,
] as const;
const MORE_HASH = "more";

type SectionEntry = (typeof SECTIONS)[number] | (typeof MORE_SECTIONS)[number];
type ChildrenOf<E> = E extends { children: infer C } ? (C extends readonly { to: infer T }[] ? T : never) : never;
type SectionTo = SectionEntry["to"] | ChildrenOf<SectionEntry>;

const DESKTOP = "(min-width: 48rem)";
const subscribeDesktop = (notify: () => void) => {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const useDesktop = (): boolean => useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches);

function SideLink({
  to,
  label,
  icon: Icon,
  collapsed,
  indent,
  tenantId,
}: {
  to: SectionTo;
  label: string;
  icon: typeof LayoutDashboardIcon;
  collapsed: boolean;
  indent?: boolean;
  tenantId: string;
}) {
  return (
    <Tooltip disabled={!collapsed}>
      <TooltipTrigger
        render={
          <Link
            to={to}
            params={{ tenantId }}
            activeOptions={{ includeSearch: false }}
            className={cn(
              "flex h-10 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-card/70 hover:text-foreground data-[status=active]:bg-card data-[status=active]:text-foreground data-[status=active]:shadow-xs",
              collapsed ? "justify-center px-0" : indent === true && "pl-[42px]",
            )}
          />
        }
      >
        <Icon className="size-[18px] shrink-0" aria-hidden="true" />
        {collapsed ? <span className="sr-only">{label}</span> : label}
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

const TAB_CLASS = "flex flex-1 flex-col items-center gap-0.5 rounded-md py-1.5 text-[11px] text-muted-foreground";
const TAB_ACTIVE = { className: "text-foreground!" };

const PhoneTabs = ({ tenantId }: { tenantId: string }) => {
  const sheet = useHashDialog();
  const desktop = useDesktop();
  const tab = ({ to, label, icon: Icon }: { to: SectionTo; label: string; icon: typeof LayoutDashboardIcon }) => (
    <Link
      key={to}
      to={to}
      params={{ tenantId }}
      activeOptions={{ includeSearch: false }}
      className={TAB_CLASS}
      activeProps={TAB_ACTIVE}
    >
      <Icon className="size-5" aria-hidden />
      {label}
    </Link>
  );
  return (
    <>
      <nav
        aria-label="Sections"
        className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-around rounded-lg bg-card p-1 shadow-float md:hidden"
      >
        {tab(OVERVIEW)}
        {tab(SESSIONS)}
        <Link
          to="/t/$tenantId/sessions/new"
          params={{ tenantId }}
          search={{ source: [], persona: [], repo: [], issue: [], model: [], prompt: [] }}
          className={TAB_CLASS}
          activeProps={TAB_ACTIVE}
        >
          <span className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground">
            <PlusIcon className="size-4" aria-hidden />
          </span>
          Start
        </Link>
        {tab(HOSTS)}
        <Link
          to="."
          hash={MORE_HASH}
          search={(search) => search}
          className={TAB_CLASS}
          aria-haspopup="dialog"
          aria-expanded={sheet.isOpen(MORE_HASH)}
        >
          <MenuIcon className="size-5" aria-hidden />
          More
        </Link>
      </nav>
      <Dialog open={!desktop && sheet.isOpen(MORE_HASH)} onOpenChange={(next) => !next && sheet.close()}>
        <DialogContent
          aria-describedby={undefined}
          className="top-auto bottom-0 left-0 w-full max-w-none translate-x-0 translate-y-0 gap-2 rounded-b-none rounded-t-lg p-4 md:hidden"
        >
          <DialogTitle>More</DialogTitle>
          <nav aria-label="More sections" className="grid max-h-[60dvh] gap-2 overflow-y-auto">
            {MORE_SECTIONS.map((section) => {
              if (!("children" in section)) {
                const { to, label, icon: Icon } = section;
                return (
                  <Link
                    key={to}
                    to={to}
                    params={{ tenantId }}
                    className="flex items-center gap-3 rounded-md border px-3 py-2 text-sm"
                    activeProps={{ className: "font-semibold text-foreground" }}
                  >
                    <Icon className="size-4" aria-hidden />
                    {label}
                  </Link>
                );
              }
              const { children, to, label, icon: Icon } = section;
              return (
                <div key={to} className="grid gap-1">
                  <Link
                    to={to}
                    params={{ tenantId }}
                    className="flex items-center gap-3 rounded-md border px-3 py-2 text-sm font-medium"
                    activeProps={{ className: "font-semibold text-foreground" }}
                  >
                    <Icon className="size-4" aria-hidden />
                    {label}
                  </Link>
                  {children.map(({ to: childTo, label: childLabel, icon: ChildIcon }) => (
                    <Link
                      key={childTo}
                      to={childTo}
                      params={{ tenantId }}
                      className="flex items-center gap-3 rounded-md border py-2 pr-3 pl-10 text-sm"
                      activeProps={{ className: "font-semibold text-foreground" }}
                    >
                      <ChildIcon className="size-4" aria-hidden />
                      {childLabel}
                    </Link>
                  ))}
                </div>
              );
            })}
          </nav>
        </DialogContent>
      </Dialog>
    </>
  );
};

const useSignOut = (): (() => void) => {
  const { ports, signedOut } = useDashboard();
  return () =>
    void ports.auth.signOut().then((failure) => {
      signedOut.set(true);
      if (failure === null) return;
      const wording = wordingOf(failure);
      toast.error(wording.title, { description: `${wording.detail} ${wording.fix}` });
    });
};

const AccountMenu = ({
  tenantId,
  tenantName,
  email,
  role,
  switchTo,
  holdsToken,
}: {
  tenantId: string;
  tenantName: string;
  email: string;
  role: string;
  switchTo: (target: SwitchTarget) => void;
  holdsToken: (target: SwitchTarget) => boolean;
}) => {
  const signOut = useSignOut();
  const navigate = useNavigate();
  const tenants = useTenants(tenantId);
  const listed = tenants.isSuccess
    ? tenants.data.map((membership) => {
        const target = { tenantId: membership.tenant.tenantId, name: membership.tenant.name };
        const held = target.tenantId === tenantId || holdsToken(target);
        return { ...target, status: `${membership.role}, ${held ? "signed in" : "sign-in needed"}` };
      })
    : [{ tenantId, name: tenantName, status: "Signed in" }];
  const failed = tenants.isError ? wordingOf(failureOf(tenants.error)) : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="icon" className="ml-auto rounded-full" aria-label={`Account ${email}`} />
        }
      >
        {email.slice(0, 1).toUpperCase() || "?"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64">
        <div className="px-1.5 py-1 text-xs font-medium text-muted-foreground normal-case tracking-normal">
          <span className="block text-sm text-foreground">{email}</span>
          <span className="block">{role}</span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Your tenants</DropdownMenuLabel>
          {listed.map((tenant) => (
            <DropdownMenuItem key={tenant.tenantId} onClick={() => switchTo(tenant)}>
              <span className="grid flex-1">
                <span className="font-medium">{tenant.name}</span>
                <span className="text-xs text-muted-foreground">{tenant.status}</span>
              </span>
              {tenant.tenantId === tenantId && <CheckIcon aria-label="current" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {tenants.isPending && <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading your tenants...</p>}
        {failed !== null && (
          <>
            <div role="alert" className="grid max-w-64 gap-0.5 px-2 py-1.5 text-xs">
              <span className="font-semibold text-destructive">{failed.title}</span>
              <span>{failed.detail}</span>
              <span className="text-muted-foreground">{failed.fix}</span>
            </div>
            <DropdownMenuItem closeOnClick={false} onClick={() => void tenants.refetch()}>
              Retry
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void navigate({ to: "/t/$tenantId/account", params: { tenantId } })}>
          Account
        </DropdownMenuItem>
        <DropdownMenuItem onClick={signOut}>Sign out of all tenants</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const SignedOutNotice = () => {
  const { ports } = useDashboard();
  const location = useLocation();
  const [failure, setFailure] = useState<Failure | null>(null);
  return (
    <div role="alert" className="border-b-2 border-destructive bg-card px-4 py-3 md:px-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">You are signed out</h2>
          <p className="text-sm text-muted-foreground">
            The sign-in for this tenant ended or was revoked. Nothing on this page updates until you sign in again.
          </p>
        </div>
        <Button onClick={() => void ports.auth.signIn(location.href).then(setFailure)}>Sign in again</Button>
      </div>
      {failure !== null && <ProblemBlock className="mt-3" error={new ApiFailure(failure)} />}
    </div>
  );
};

export const AppShell = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId" });
  const { ports } = useDashboard();
  const signedOut = useSignedOut();
  const whoami = useWhoami(tenantId);
  const liveFailure = useLiveEvents(tenantId);
  const stored = ports.auth.signedInTenants().find((tenant) => tenant.tenantId === tenantId);
  const tenantName = whoami.data?.tenant.name ?? stored?.tenantName ?? tenantId;
  const email = whoami.data?.principal.email ?? stored?.email ?? "";
  const role = whoami.data?.principal.role ?? "";
  const { switching, holdsToken, switchTo } = useSwitchTenant(tenantId);
  const [collapsed, setCollapsed] = useState(false);
  return (
    <TooltipProvider delay={300}>
      <div className="flex min-h-svh">
        <aside
          className={cn(
            "sticky top-0 hidden h-svh shrink-0 flex-col gap-6 overflow-y-auto px-3 py-5 transition-[width] duration-200 md:flex",
            collapsed ? "w-[76px]" : "w-[248px]",
          )}
        >
          <header className={cn("flex items-center gap-2", collapsed && "flex-col")}>
            <Link
              to={OVERVIEW.to}
              params={{ tenantId }}
              aria-label="Overview"
              className={cn("flex h-10 items-center px-3", collapsed && "px-0")}
            >
              {collapsed ? <LogoMark size={28} /> : <Logo />}
            </Link>
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn(!collapsed && "ml-auto")}
              aria-label={collapsed ? "Expand the sidebar" : "Collapse the sidebar"}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
            </Button>
          </header>
          <nav aria-label="Sections" className="grid gap-1">
            {SECTIONS.map((section) => {
              if (!("children" in section)) {
                return <SideLink key={section.to} {...section} collapsed={collapsed} tenantId={tenantId} />;
              }
              const { children, ...link } = section;
              return (
                <Fragment key={link.to}>
                  <SideLink {...link} collapsed={collapsed} tenantId={tenantId} />
                  {children.map((child) => (
                    <SideLink key={child.to} {...child} collapsed={collapsed} indent={!collapsed} tenantId={tenantId} />
                  ))}
                </Fragment>
              );
            })}
          </nav>
          <div className="mt-auto grid">
            <SideLink {...ACCOUNT} collapsed={collapsed} tenantId={tenantId} />
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col has-data-fill:h-svh">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 px-4 md:px-10">
            <span className="md:hidden">
              <LogoMark size={24} />
            </span>
            <AccountMenu
              tenantId={tenantId}
              tenantName={tenantName}
              email={email}
              role={role}
              switchTo={switchTo}
              holdsToken={holdsToken}
            />
          </header>
          {signedOut && <SignedOutNotice />}
          {!signedOut && liveFailure !== null && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 border-b bg-muted/50 px-4 py-2 text-sm md:px-10"
            >
              <span>Live updates stopped</span>
              {liveFailure.reconnect !== undefined && (
                <Button size="sm" variant="outline" onClick={liveFailure.reconnect}>
                  Reconnect
                </Button>
              )}
            </div>
          )}
          {switching !== null && (
            <div className="border-b px-4 py-3 md:px-10">
              <SwitchingNotice switching={switching} onRetry={() => switchTo(switching.target)} />
            </div>
          )}
          <main
            inert={signedOut}
            className="px-4 pt-5 pb-28 data-[inert=true]:opacity-50 md:px-10 md:pt-9 has-data-fill:min-h-0 has-data-fill:flex-1 has-data-fill:p-0"
            data-inert={signedOut}
          >
            <Outlet />
          </main>
        </div>
        <PhoneTabs tenantId={tenantId} />
        <Toaster />
      </div>
    </TooltipProvider>
  );
};
