import assert from "node:assert/strict";
import { join } from "node:path";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Root } from "react-dom/client";
import { createServer as createViteServer } from "vite";

const nodeNetwork = {
  fetch,
  Request,
  Response,
  Headers,
  AbortController,
  AbortSignal,
  Blob,
  FormData,
  ReadableStream,
  WritableStream,
  TransformStream,
};
const nodeTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
GlobalRegistrator.register({ url: "http://localhost/" });
Object.assign(globalThis, { BASE_UI_ANIMATIONS_DISABLED: true });
const domTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
Object.assign(globalThis, nodeNetwork, nodeTimers);
const vite = await createViteServer({
  root: join(import.meta.dirname, ".."),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  ssr: { noExternal: [/^@tanstack\//], resolve: { conditions: ["tumpel-source", "browser", "development"] } },
});
const { App } = (await vite.ssrLoadModule("/src/app.tsx")) as typeof import("../src/app.tsx");
const { createHttpApi } = (await vite.ssrLoadModule("/src/api/http.ts")) as typeof import("../src/api/http.ts");
const { notifyUpdate } = (await vite.ssrLoadModule(
  "/src/shell/app-shell.tsx",
)) as typeof import("../src/shell/app-shell.tsx");
await vite.close();
Object.assign(globalThis, domTimers);
const { createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createMemoryHistory } = await import("@tanstack/react-router");

export const { fireEvent, screen, waitFor, within } = await import("@testing-library/dom");
export { notifyUpdate };

export const renderApp = (
  apiOrigin: string,
  path: string,
  onUnrecognised: (unrecognised: unknown[]) => void = (unrecognised) => assert.deepEqual(unrecognised, []),
): Root => {
  const api = createHttpApi(apiOrigin, "tnt_a", async () => ({ kind: "Token", token: "token" }), onUnrecognised);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  root.render(
    createElement(App, {
      ports: {
        apiFor: () => api,
        apiOrigin,
        auth: {
          signIn: () => assert.fail("signIn"),
          finishSignIn: () => assert.fail("finishSignIn"),
          signedInTenants: () => [{ tenantId: "tnt_a", tenantName: "Tenant", email: "user@example.com" }],
          signOut: async () => null,
        },
        reportIssueUrl: "https://example.com/issues",
        now: Date.now,
      },
      history: createMemoryHistory({ initialEntries: [path] }),
    }),
  );
  return root;
};

export const unregisterDom = () => GlobalRegistrator.unregister();
