import { Link, Outlet } from "@tanstack/react-router";
import {
  BlocksIcon,
  BotIcon,
  ChartLineIcon,
  CircleUserIcon,
  GavelIcon,
  KeyRoundIcon,
  LayersIcon,
  LayoutDashboardIcon,
  MenuIcon,
  PackageIcon,
  PlugIcon,
  PlusIcon,
  ServerIcon,
  SettingsIcon,
  TerminalIcon,
  UsersIcon,
  UsersRoundIcon,
  ZapIcon,
} from "lucide-react";
import { Logo, LogoMark } from "../components/logo";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { tenantPath } from "./harness";

interface Section {
  path: string;
  label: string;
  icon: typeof BotIcon;
  indent?: boolean;
}

const OVERVIEW: Section = { path: "/overview", label: "Overview", icon: LayoutDashboardIcon };
const SESSIONS: Section = { path: "/sessions", label: "Sessions", icon: TerminalIcon };
const HOSTS: Section = { path: "/hosts", label: "Hosts", icon: ServerIcon };
const METRICS: Section = { path: "/metrics", label: "Metrics", icon: ChartLineIcon };
const ACCOUNT: Section = { path: "/account", label: "Account", icon: CircleUserIcon };
const HARNESSES: Section[] = [
  { path: "/harnesses", label: "Harnesses", icon: LayersIcon },
  { path: "/harnesses/arbiters", label: "Arbiters", icon: GavelIcon, indent: true },
];
const PEOPLE: Section[] = [
  { path: "/personas", label: "Personas", icon: BotIcon },
  { path: "/crews", label: "Crews", icon: UsersRoundIcon },
  { path: "/triggers", label: "Triggers", icon: ZapIcon },
];
const SETUP: Section[] = [
  { path: "/secrets", label: "Secret sets", icon: KeyRoundIcon },
  { path: "/connections", label: "Connections", icon: PlugIcon },
  { path: "/connectors", label: "Connectors", icon: BlocksIcon },
  { path: "/members", label: "Members", icon: UsersIcon },
  { path: "/prebuilds", label: "Prebuilds", icon: PackageIcon },
  { path: "/settings", label: "Settings", icon: SettingsIcon },
];
const SIDE = [OVERVIEW, SESSIONS, HOSTS, METRICS, ...HARNESSES, ...PEOPLE, ...SETUP];
const MORE = [METRICS, ...PEOPLE, ...HARNESSES, ...SETUP, ACCOUNT];
const MORE_HASH = "more";
const TAB =
  "flex flex-1 flex-col items-center gap-0.5 rounded-md py-1.5 text-[11px] text-muted-foreground data-[status=active]:text-foreground";

const SideLink = ({ path, label, icon: Icon, indent }: Section) => (
  <Link
    to={tenantPath(path)}
    activeOptions={{ includeSearch: false }}
    className={cn(
      "flex h-10 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-card/70 hover:text-foreground data-[status=active]:bg-card data-[status=active]:text-foreground data-[status=active]:shadow-xs",
      indent === true && "pl-[42px]",
    )}
  >
    <Icon className="size-[18px] shrink-0" aria-hidden />
    {label}
  </Link>
);

const TabLink = ({ path, label, icon: Icon }: Section) => (
  <Link to={tenantPath(path)} className={TAB}>
    <Icon className="size-5" aria-hidden />
    {label}
  </Link>
);

export const CrewsShell = () => {
  const sheet = useHashDialog();
  return (
    <div className="flex min-h-svh">
      <aside className="sticky top-0 hidden h-svh w-[248px] shrink-0 flex-col gap-6 overflow-y-auto px-3 py-5 md:flex">
        <header className="flex h-10 items-center px-3">
          <Logo />
        </header>
        <nav aria-label="Sections" className="grid gap-1">
          {SIDE.map((section) => (
            <SideLink key={section.path} {...section} />
          ))}
        </nav>
        <div className="mt-auto grid">
          <SideLink {...ACCOUNT} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 px-4 md:px-10">
          <span className="md:hidden">
            <LogoMark size={24} />
          </span>
          <Button variant="outline" size="icon" className="ml-auto rounded-full" aria-label="Account">
            U
          </Button>
        </header>
        <main className="px-4 pt-5 pb-28 md:px-10 md:pt-9">
          <Outlet />
        </main>
      </div>
      <nav
        aria-label="Tabs"
        className="fixed inset-x-4 bottom-4 z-30 flex justify-around rounded-lg bg-card p-1 shadow-float md:hidden"
      >
        <TabLink {...OVERVIEW} />
        <TabLink {...SESSIONS} />
        <Link to={tenantPath("/sessions/new")} className={TAB}>
          <span className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground">
            <PlusIcon className="size-4" aria-hidden />
          </span>
          Start
        </Link>
        <TabLink {...HOSTS} />
        <Link
          to="."
          hash={MORE_HASH}
          search={(search) => search}
          activeOptions={{ includeHash: true }}
          className={TAB}
          aria-haspopup="dialog"
          aria-expanded={sheet.isOpen(MORE_HASH)}
        >
          <MenuIcon className="size-5" aria-hidden />
          More
        </Link>
      </nav>
      <Dialog open={sheet.isOpen(MORE_HASH)} onOpenChange={(open) => !open && sheet.close()}>
        <DialogContent className="top-auto bottom-0 left-0 w-full max-w-none translate-x-0 translate-y-0 gap-2 rounded-t-lg rounded-b-none p-4 md:hidden">
          <DialogTitle>More</DialogTitle>
          <nav aria-label="More sections" className="grid max-h-[60dvh] gap-2 overflow-y-auto">
            {MORE.map(({ path, label, icon: Icon, indent }) => (
              <Link
                key={path}
                to={tenantPath(path)}
                className={cn(
                  "flex items-center gap-3 rounded-md border px-3 py-2 text-sm data-[status=active]:font-semibold",
                  indent === true && "pl-10",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
        </DialogContent>
      </Dialog>
    </div>
  );
};
