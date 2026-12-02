# @bevelo/docs

The docs site: TanStack Start, Vite and fumadocs' TanStack adapter. This is what
`pnpm run docs` starts and what the `docs` and `docs-app` e2e projects run.

```sh
pnpm --filter @bevelo/docs dev        # http://localhost:5322, regenerates content first
pnpm --filter @bevelo/docs build      # generate, then vite build
pnpm --filter @bevelo/docs start      # the built server on 5322 (PORT overrides)
pnpm --filter @bevelo/docs typecheck  # tsc --noEmit
```

5320 is the playground, 5322 this app.

## Layout

| Path | What it holds |
| --- | --- |
| `src/routes/**` | File-based routes (TanStack Router, generated `routeTree.gen.ts`) |
| `src/routes/__root.tsx` | The document, the site chrome and the root `head()` |
| `src/routes/docs.tsx` | The docs layout, a route with an `<Outlet />` |
| `src/routes/docs/index.tsx`, `src/routes/docs/$.tsx` | Every docs page, rendered by `components/docs-page.tsx`; each route's `loader` turns an unknown slug into a 404 |
| `src/routes/md.tsx`, `src/routes/md/$.tsx` | Each page as Markdown (server handlers) |
| `src/server.ts` | Rewrites `/docs/<slug>.md` to `/md/<slug>` before the router sees the URL |
| `src/routes/llms[.]txt.tsx` | `llms.txt` (the bracket escape keeps the dot in the filename) |
| `src/routes/api/search/$framework.tsx` | The per-framework search index, over `lib/search-index.server.ts` |
| `src/routes/og/$.tsx` | Open Graph cards, rendered by `takumi-js` in `lib/og.server.tsx` |
| `src/lib/source.ts` | The fumadocs content collection (`fumadocs-mdx/vite`) |

Links use `fumadocs-core/framework`'s `Link` and `usePathname`, which the
TanStack adapter backs with TanStack Router. Tailwind runs through
`@tailwindcss/vite`, and Geist is self-hosted through
`@fontsource-variable/geist` and `@fontsource-variable/geist-mono`.

## Content

`src/content/docs/<framework>/components` holds five hand-written page trees,
one per framework (react, vue, svelte, solid, web-components); each page carries
its own framework's prose and examples, and a page for a component a framework
does not ship says so rather than showing another adapter's snippet as its own.
The rest of `src/content/docs` (guides, tokens, core) is hand-written too, and
no script overwrites it, except `changelog.mdx`, which is generated from
`CHANGELOG.md`.

`scripts/generate-registry.mjs` writes `src/generated/registry.json` from
`@bevelo/examples` and fails the build when a registry component has no page in
a framework tree, when a `meta.json` disagrees with the registry, or when a
component page still uses shared `<FrameworkTabs>`. The other scripts write
`src/generated/example-data/**`, `src/generated/reference/*.json` and
`public/examples/**` from `@bevelo/core`, the token file, the attribute contract
and `CHANGELOG.md`; `scripts/parts.mjs` first refreshes the `data-part` contract
in `scripts/parts.generated.ts`. `dev` and `build` run them before Vite, so
generated data is never stale.

## Server-only modules

TanStack Start's import protection treats `*.server.*` as server-only: the module is
replaced with a stub in the client build. `lib/page-markdown.server.ts`,
`lib/search.server.ts`, `lib/markdown-response.server.ts` and `lib/og.server.tsx` use it
for what a browser must never bundle - `node:fs`, the search indexer, and the native
image renderer.

## Build notes

- **Prerendering** writes the home page, the sink and every docs page as static
  HTML. The page list is generated from `src/content/docs` (see `pages` in
  vite.config.ts), so the build does not rely on a link crawl. Search, Markdown and
  Open Graph endpoints stay on the server.
- **Open Graph image URLs** are relative (`/og/docs/react/components/button`); a
  crawler resolves them against the page it fetched. The card is a 1200x630 PNG
  set in Geist.
- **Compiled example bundles** under `public/examples/` are produced by
  `scripts/build-examples.mjs` with Vite's bundler. They are gitignored build
  artifacts.
- **React** is pinned to 19.3.1 here because fumadocs imports `useEffectEvent`.
  `resolve.dedupe` in vite.config.ts keeps the workspace packages on this app's
  single React instance.
