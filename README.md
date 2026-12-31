# tumpel dashboard

The web dashboard for tumpel, and `@tumpel/pages`, the design tokens and page shell that the dashboard and the control plane's server-rendered pages share.

## Packages

- `packages/dashboard` (`@tumpel/dashboard`): a React single-page app built with Vite. Its components and Storybook stories sit in `src/`.
- `packages/pages` (`@tumpel/pages`): the design tokens, the page shell, and the server-rendered pages.

The types, schemas and API client come from the `tumpel/protocol` release tarballs, pinned by URL in `packages/dashboard/package.json`.

## Screenshots

The screenshots show the dashboard with the placeholder data from the Storybook stories. Every push to `main` publishes the Storybook at <https://tumpel.github.io/dashboard/>.

![Overview: setup progress, host and session counts, metrics and box slots.](doc/screenshots/overview.png)

![Sessions: the session list with search, state filters, titles and work items.](doc/screenshots/sessions.png)

![Session detail: an open session beside the list, with a finished turn's answer, a running turn's tool calls and a waiting prompt.](doc/screenshots/session-detail.png)

![Hosts: enrolled hosts with state, version, labels and free box slots.](doc/screenshots/hosts.png)

![Metrics: turns, failures, startup time and spend over the last 24 hours.](doc/screenshots/metrics.png)

![Triggers: the events that start sessions, with the last run of each.](doc/screenshots/triggers.png)

![Secret sets: credential sets with expiry and the personas that use them.](doc/screenshots/secret-sets.png)

![Account: signed-in devices, notifications and the MCP server URL.](doc/screenshots/account.png)

## The API origin

One build serves every stage. The dashboard reads the control plane origin at runtime from a meta tag in the page head:

```html
<meta name="tumpel-api-origin" content="https://api.example.com">
```

The built `index.html` carries no such tag. The server that hosts the dashboard must insert it into the `<head>` of every HTML response, including the single-page fallback for deep links. The content must be a bare `http` or `https` origin: scheme, host and optional port, with no path and no trailing slash. A Cloudflare Worker does it with `HTMLRewriter`:

```ts
new HTMLRewriter()
  .on("head", {
    element: (head) => head.append(`<meta name="tumpel-api-origin" content="${env.API_ORIGIN}">`, { html: true }),
  })
  .transform(response);
```

When the tag is missing or holds anything other than a bare origin, the dashboard shows what is wrong and the tag to insert instead of the app.

For `npm run dev -w @tumpel/dashboard`, set `TUMPEL_API_ORIGIN` and the dev server inserts the tag.

## `@tumpel/pages`

`npm run build -w @tumpel/pages` compiles `@tumpel/pages` to `.js` and `.d.ts` in `packages/pages/dist`. The package also exports `@tumpel/pages/tokens.css` and `@tumpel/pages/shell.css`. Inside this repo the dashboard reads the TypeScript source through the `tumpel-source` export condition.

## Releases

A `vX.Y.Z` tag releases. The version must match `version` in both `packages/dashboard/package.json` and `packages/pages/package.json`. The GitHub release carries two npm tarballs, each with a `.sha256` file:

- `dashboard-X.Y.Z.tgz`: `@tumpel/dashboard`, which holds only the built static assets in `dist/` and no dependencies.
- `pages-X.Y.Z.tgz`: `@tumpel/pages`, compiled to `.js` and `.d.ts`, with `tokens.css` and `shell.css`.

Pin each exactly by URL:

```json
"@tumpel/dashboard": "https://github.com/tumpel/dashboard/releases/download/v0.1.0/dashboard-0.1.0.tgz",
"@tumpel/pages": "https://github.com/tumpel/dashboard/releases/download/v0.1.0/pages-0.1.0.tgz"
```

Serve `node_modules/@tumpel/dashboard/dist` as static assets with a single-page fallback to `index.html`, and insert the API origin tag described above.

`npm run pack` builds both tarballs into `release/`, and `npm run pack:check` installs them in a scratch directory and imports them.

## Development

```sh
npm install
npm run check
npm test
npm run build
npm run storybook -w @tumpel/dashboard
```

## Licence

Apache-2.0. See `LICENSE` and `NOTICE`.
