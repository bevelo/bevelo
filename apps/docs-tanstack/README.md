# @ui-kit/docs-tanstack

The docs site: TanStack Start, Vite and fumadocs' TanStack adapter. This is what
`pnpm run docs` starts and what the `docs` and `docs-tanstack` e2e projects run;
the Vite and Next apps it replaced (apps/docs, apps/docs-next) are gone.

```sh
pnpm --filter @ui-kit/docs-tanstack dev        # http://localhost:5322, regenerates content first
pnpm --filter @ui-kit/docs-tanstack build      # generate, then vite build
pnpm --filter @ui-kit/docs-tanstack start      # the built server on 5322 (PORT overrides)
pnpm --filter @ui-kit/docs-tanstack typecheck  # tsc --noEmit
```

5320 is the playground, 5322 this app.

## What moved, and to what

| Next | here |
| --- | --- |
| `src/app/**` file-system routes | `src/routes/**` file-based routes (TanStack Router, generated `routeTree.gen.ts`) |
| `app/layout.tsx`, `export const metadata` | `routes/__root.tsx` + each route's `head()` |
| `app/docs/layout.tsx` | `routes/docs.tsx` (a route with an `<Outlet />`) |
| `app/docs/[[...slug]]/page.tsx` | `routes/docs/index.tsx` + `routes/docs/$.tsx`, rendering `components/docs-page.tsx` |
| `generateStaticParams` | each route's `loader` (the 404 for a slug the content does not have) |
| `app/md/[[...slug]]/route.ts` | `routes/md.tsx` + `routes/md/$.tsx` (server handlers) |
| `next.config.mjs` rewrites (`/docs/<slug>.md` -> `/md/<slug>`) | `src/server.ts`, which rewrites the URL before the router sees it |
| `app/llms.txt/route.ts` | `routes/llms[.]txt.tsx` (the bracket escape is how a filename keeps a dot) |
| `app/api/search/route.ts` | `routes/api/search.tsx` over `lib/search.server.ts` |
| `app/og/[...slug]/route.tsx` + `lib/og.tsx` | `routes/og/$.tsx` + `lib/og.server.tsx` (takumi-js renders the same JSX) |
| `next/link`, `next/navigation` | `fumadocs-core/framework`'s `Link` / `usePathname` (the TanStack adapter) |
| `notFound()` | `throw notFound()` from `@tanstack/react-router` |
| `fumadocs-mdx/next` + `fumadocs-ui/provider/next` | `fumadocs-mdx/vite` + `fumadocs-ui/provider/tanstack` |
| `next/font` (geist) | `@fontsource-variable/geist` + `@fontsource-variable/geist-mono` |
| `postcss.config.mjs` (`@tailwindcss/postcss`) | `@tailwindcss/vite` in vite.config.ts |

## Content

`src/content/docs/<framework>/components` holds five hand-written page trees,
one per framework (react, vue, svelte, solid, web-components); each page carries
its own framework's prose and examples, and a page for a component that
framework has not ported yet says so rather than showing another adapter's
snippet as its own. The rest of `src/content/docs` (guides, tokens, core) is
hand-written too, and no script overwrites it.

`scripts/generate-registry.mjs` writes `src/generated/registry.json` from
`@ui-kit/examples` and fails the build when a registry component has no page in
a framework tree, when a `meta.json` disagrees with the registry, or when a
component page still uses shared `<FrameworkTabs>`. The other scripts write
`src/generated/example-data/**`, `src/generated/reference/*.json` and
`public/examples/**` from `@ui-kit/core`, the token file, the attribute contract
and `CHANGELOG.md`; `scripts/parts.mjs` first refreshes the `data-part` contract
(`scripts/parts.generated.ts` plus the table in `docs/REACT-PARITY.md`). `dev`
and `build` run them before Vite, so generated data can never be stale.

## Server-only modules

TanStack Start's import protection treats `*.server.*` as server-only: the module is
replaced with a stub in the client build. `lib/page-markdown.server.ts`,
`lib/search.server.ts`, `lib/markdown-response.server.ts` and `lib/og.server.tsx` use it
for what a browser must never bundle - `node:fs`, the search indexer, and the native
image renderer.

## What the Next build did, and what this one does instead

- **Prerendering is off, deliberately.** See `prerender` in vite.config.ts: Next wrote
  every route to static HTML at build time, and the equivalent here is the plugin's
  crawler, which starts its own server on an ephemeral port - a server that never
  accepted a connection in this environment, failing the build rather than writing a
  half-finished dist. The routes render on demand instead: the same HTML, per request.
  Turning the crawl back on is a one-line change once that server starts reliably.
- **Fonts.** Geist is self-hosted through Fontsource instead of `next/font`, which only
  exists inside Next. Same faces, same CSS variables.
- **The Open Graph card** is rendered by `takumi-js` instead of `next/og`. Same JSX, same
  1200x630 PNG, same cache headers, and takumi embeds the same Geist face.
- **Open Graph image URLs** are relative (`/og/docs/react/components/button`). Next resolved them
  against `metadataBase` (its `NEXT_PUBLIC_SITE_URL` env var); a crawler resolves them
  against the page it fetched.
- **Compiled example bundles** under `public/examples/` are produced by
  `scripts/build-examples.mjs` with Vite 8's bundler. They are gitignored build
  artifacts; every committed generated file is byte-identical.
- **React** is 19.3.1 here and 19.1.1 in the rest of the workspace: fumadocs 16.19 imports
  `useEffectEvent`, which React 19.1 does not have. `resolve.dedupe` in vite.config.ts keeps
  the workspace packages on this app's single React instance.
