import assert from "node:assert/strict";
import { join } from "node:path";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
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
const domTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
const inFlight = new Set<Promise<Response>>();
const trackedFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const read = nodeNetwork
    .fetch(input, init)
    .then(async (response) =>
      response.body === null ? response : new Response(await response.arrayBuffer(), response),
    );
  inFlight.add(read);
  const settle = () => inFlight.delete(read);
  void read.then(settle, settle);
  return read;
};
Object.assign(globalThis, nodeNetwork, nodeTimers, { fetch: trackedFetch });
const vite = await createViteServer({
  root: join(import.meta.dirname, ".."),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  ssr: { noExternal: [/^@tanstack\//], resolve: { conditions: ["tumpel-source", "browser", "development"] } },
});
const { App } = (await vite.ssrLoadModule("/src/app.tsx")) as typeof import("../src/app.tsx");
const { createHttpApi } = (await vite.ssrLoadModule("/src/api/http.ts")) as typeof import("../src/api/http.ts");
await vite.close();
Object.assign(globalThis, domTimers);
export const { fireEvent, screen, waitFor } = await import("@testing-library/dom");
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createMemoryHistory } = await import("@tanstack/react-router");

export const renderApp = (apiOrigin: string, path: string): (() => Promise<void>) => {
  const api = createHttpApi(
    apiOrigin,
    "tnt_a",
    async () => ({ kind: "Token", token: "token" }),
    (unrecognised) => assert.deepEqual(unrecognised, []),
  );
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
  return async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await act(async () => root.unmount());
    while (inFlight.size > 0) await Promise.allSettled(inFlight);
    await new Promise((resolve) => setImmediate(resolve));
    await GlobalRegistrator.unregister();
  };
};
