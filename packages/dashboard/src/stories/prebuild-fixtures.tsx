import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext } from "react";
import { createQueryClient, createSignedOutStore, DashboardProvider } from "../context";
import type { Prebuild, PrebuildConfiguration, PrebuildPreview } from "../screens/prebuild/model";
import type { SecretSetChoice } from "../screens/prebuild/onboarding-wizard";
import { fakeApi, fakeAuth, TENANT_ID } from "./harness";

export const MOBILE_390 = { viewport: { value: "390-844", isRotated: false } };

const ports = {
  apiFor: () => fakeApi(),
  apiOrigin: "https://api.example.com",
  auth: fakeAuth(),
  reportIssueUrl: "https://github.com/tumpel/dashboard/issues/new",
  now: () => Date.parse("2026-12-21T14:02:11+01:00"),
};

const signedOut = createSignedOutStore();
const queryClient = createQueryClient(signedOut);

const PageContent = createContext<ReactNode>(null);

const PageBody = () => (
  <div className="min-h-screen bg-background p-4 text-foreground sm:p-6">{useContext(PageContent)}</div>
);

const router = createRouter({
  routeTree: createRootRoute({ component: PageBody }),
  history: createMemoryHistory(),
});

export const Page = ({ children }: { children: ReactNode }) => (
  <DashboardProvider value={{ ports, signedOut }}>
    <QueryClientProvider client={queryClient}>
      <PageContent.Provider value={children}>
        <RouterProvider router={router} />
      </PageContent.Provider>
    </QueryClientProvider>
  </DashboardProvider>
);

const digest = (seed: string): string => seed.repeat(64).slice(0, 64);

export const FAILED_KEY = { inputDigest: digest("e7"), guestImageDigest: digest("4b") };

const configuration = (
  repository: string,
  status: PrebuildConfiguration["status"],
  overrides: Partial<PrebuildConfiguration> = {},
): PrebuildConfiguration => ({
  prebuildConfigurationId: `pbc_${repository.replaceAll("/", "_")}`,
  repository: `https://github.com/${repository}`,
  branch: "main",
  secretSetIds: ["sst_registry"],
  automaticBuilds: true,
  rebuildOnBaseImageChange: true,
  status,
  principalId: "prn_placeholder01",
  onboardedAt: "2026-12-02T10:14:00+01:00",
  createdAt: Date.parse("2026-12-02T10:14:00+01:00"),
  updatedAt: Date.parse("2026-12-21T11:03:00+01:00"),
  ...overrides,
});

export const ACTIVE = configuration("owner/repo-name", { state: "Active", prebuildId: "pbd_active" });
export const PENDING = configuration("owner/docs-site", { state: "Pending", prebuildId: "pbd_first" });
export const INACTIVE = configuration(
  "owner/legacy-api",
  { state: "Inactive", prebuildId: "pbd_kept" },
  { automaticBuilds: false, branch: "release/2026" },
);
export const FAILING = configuration("owner/web-app", {
  state: "Failing",
  reason: "ConfigInvalid",
  detail:
    "The devcontainer config on main names an image. Tumpel builds on its own base image, so remove the image field.",
  failedKey: FAILED_KEY,
  failedBuilds: 3,
});
export const FAILING_BASE_GONE = configuration("owner/mobile-client", {
  state: "Failing",
  reason: "BaseImageGone",
  detail: "The newest prebuild sits on base image sha256:9c1f3e7a2b40, which this tenant no longer keeps.",
  failedKey: null,
  failedBuilds: 0,
});
export const FAILED = configuration("owner/data-pipeline-with-a-long-repository-name", {
  state: "Failed",
  detail: "npm ci exited with code 1: the registry answered 401 for @owner/internal-utils.",
  failedKey: FAILED_KEY,
  failedBuilds: 10,
});

export const CONFIGURATION_ROWS = [
  { tenantId: TENANT_ID, configuration: FAILED, newestBuildAt: "2026-11-30T09:12:00+01:00" },
  { tenantId: TENANT_ID, configuration: FAILING, newestBuildAt: "2026-12-20T16:40:00+01:00" },
  { tenantId: TENANT_ID, configuration: PENDING, newestBuildAt: null },
  { tenantId: TENANT_ID, configuration: ACTIVE, newestBuildAt: "2026-12-21T11:03:00+01:00" },
  { tenantId: TENANT_ID, configuration: INACTIVE, newestBuildAt: "2026-10-04T08:00:00+02:00" },
];

export const SECRET_SETS: SecretSetChoice[] = [
  { secretSetId: "sst_registry", name: "Package registry", members: 1 },
  { secretSetId: "sst_cloud", name: "Cloud read-only", members: 3 },
  { secretSetId: "sst_maps", name: "Maps API key for the integration tests", members: 1 },
];

export const PREVIEW: PrebuildPreview = {
  repository: "https://github.com/owner/repo-name",
  configSource: "RepositoryFile",
  branch: "main",
  inputDigest: digest("d4"),
  containerEnv: {},
  keyFiles: ["package-lock.json", ".nvmrc", "packages/*/package.json"],
  commands: [
    { lifecycle: "OnCreateCommand", label: "onCreateCommand", argv: ["npm", "ci"] },
    {
      lifecycle: "UpdateContentCommand",
      label: "updateContentCommand",
      argv: ["npm", "run", "build", "--if-present"],
    },
  ],
  findings: [],
};

export const PREVIEW_FINDINGS: PrebuildPreview = {
  ...PREVIEW,
  findings: [
    {
      code: "ToolchainMismatch",
      field: ".nvmrc",
      detail: "The repository pins Node 22.1.0 and the base image runs Node 26.13.1.",
      fix: "Update .nvmrc to 26.13.1, or remove it.",
    },
  ],
};

const build = (overrides: Partial<Prebuild>): Prebuild => ({
  prebuildId: "pbd_active",
  tenantId: TENANT_ID,
  prebuildConfigurationId: ACTIVE.prebuildConfigurationId,
  repository: ACTIVE.repository,
  branch: "main",
  headSha: "4f2a9c1e0b7d",
  key: { inputDigest: digest("d4"), guestImageDigest: digest("4b") },
  status: {
    state: "Done",
    layerDigest: digest("a3"),
    layerSizeBytes: 812_000_000,
    finishedAt: "2026-12-21T11:09:00+01:00",
  },
  startedBy: { kind: "Merge", deliveryId: "dlv_placeholder" },
  startedAt: "2026-12-21T11:03:00+01:00",
  logUrl: "https://api.example.com/v1/sessions/ses_placeholder01/transcript",
  createdAt: Date.parse("2026-12-21T11:03:00+01:00"),
  updatedAt: Date.parse("2026-12-21T11:09:00+01:00"),
  ...overrides,
});

export const BUILD_DONE = build({});
export const BUILD_RUNNING = build({
  prebuildId: "pbd_first",
  status: { state: "Building" },
  startedBy: { kind: "Onboarding", principalId: "prn_placeholder01" },
  startedAt: "2026-12-21T13:58:00+01:00",
});
export const BUILD_FAILED = build({
  prebuildId: "pbd_failed",
  status: { state: "Failed", phase: "Build", finishedAt: "2026-12-21T10:04:00+01:00" },
  key: FAILED_KEY,
  startedBy: { kind: "Person", principalId: "prn_placeholder01" },
});

export const FAILED_LOG = [
  "$ npm ci",
  "npm warn deprecated inflight@1.0.6: This module is not supported",
  "npm error code E401",
  "npm error 401 Unauthorized - GET https://npm.pkg.github.com/@owner%2finternal-utils - authentication token not provided",
  "npm error A complete log of this run can be found in: /home/tumpel/.npm/_logs/2026-12-21T10_03_41_221Z-debug-0.log",
  "onCreateCommand failed with exit code 1",
];

export const RUNNING_LOG = [
  "$ npm ci",
  "added 1312 packages, and audited 1313 packages in 41s",
  "$ npm run build --if-present",
  "> repo-name@0.0.0 build",
  "> tsc -b && vite build",
];
