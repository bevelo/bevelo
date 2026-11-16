# Documentation

The docs site is **apps/docs-tanstack**: a TanStack Start app (Vite under the hood) with
fumadocs, server-rendering one page per route. It is what `pnpm docs` starts:

```sh
pnpm run docs      # the docs site, http://localhost:5322
pnpm docs:vite     # the older Vite docs app, http://localhost:5323
```

(`pnpm docs` on its own is pnpm's own command - `pnpm docs <package>` opens a
package's page - so the script is reachable as `pnpm run docs`, or as
`vp run --filter @ui-kit/docs-tanstack dev`.)

## Why this app

The reference kit (ui-sdk-repo) has exactly one docs app, Next.js + fumadocs. This
repo grew three over time: its own Vite site (`apps/docs`), a Next + fumadocs port
(`apps/docs-next`), and then a TanStack Start port of the same pages. Two docs sites
for one kit means two copies of every page and two places for a fact to go stale, and
Next was the heaviest build in the repo for what it served, so `apps/docs-next` is
deleted: the TanStack app is the docs site now. It is the one with server-rendered
HTML for every route, a search index built from the same source the pages render,
`.md` pages and `llms.txt` for agents, live Vue/Solid/Svelte examples next to the
React one, and one content file per page.

## What moved, and what each app owns now

`apps/docs-tanstack` (the docs site):

| surface | how it is produced |
| --- | --- |
| component pages | `scripts/generate-content.mjs` from `@ui-kit/examples` + `@ui-kit/core`: every variant, its framework tabs, keyboard table, notes and API table, so a page cannot drift from the component |
| guides | authored MDX in `src/content/docs` |
| Tokens | `scripts/generate-reference.mjs` parses `packages/styles/src/tokens.css` |
| Data attributes | the generator reads `apps/docs/src/lib/data-attributes.ts` (the authored meanings and per-component list) and the `data-part` markers in `packages/core/src/components`; the parts table is derived, never retyped |
| Web elements | derived at build time from each component's runtime prop schema and the adapter's naming rules |
| Changelog | `CHANGELOG.md` converted to MDX by the generator, so the page is the file |
| Guides index, `llms.txt`, `*.md`, OG images, search | route handlers over the same source |

`apps/docs` (the older Vite site, kept as a preview/test surface only):

- it is the repo's only Vite dev surface, so it is the one place a **Fast Refresh**
  test can run (`pnpm docs:vite`, and the `docs-vite` e2e project);
- it still hosts the **sink gallery** (the bento grid of small interfaces), which
  the fumadocs app does not embed - see the gap below;
- `pnpm check:llms` and `pnpm check:mdx` still run its content scripts, and
  `pnpm prerender` builds it, so it is built by `pnpm build:apps` and kept green.

## The gap

**The sink gallery lives only in the Vite app and the playground.** The grid is
`apps/playground/src/tiles.tsx` (a 278 KB module that imports `@ui-kit/dnd`,
`@ui-kit/motion`, `@ui-kit/shortcuts` and its own 90 KB stylesheet), and the Vite
docs page is a two-line wrapper that imports it. The docs app depends on none of
those packages, and importing another app's source plus its global stylesheet into
the docs app's server bundle is not a move this pass was willing to make blind. A
reader who wants the sink has two real doors: the playground
(`pnpm playground`, http://localhost:5320) and the Vite docs' `#sink` page
(`pnpm docs:vite`, /sink). Porting it means extracting the tiles into a package -
the honest next step, and the one gap.

Everything else the Vite app shows a reader has a fumadocs page: component pages
with live examples, guides, tokens, data attributes with the generated parts table,
web elements, changelog, search, keyboard tables and props.

## How a page is generated

- `apps/docs-tanstack/scripts/generate-content.mjs` - component pages and
  `registry.json`.
- `apps/docs-tanstack/scripts/generate-framework-examples.mjs` - the compiled Vue,
  Solid and Svelte adapters for the framework tabs.
- `apps/docs-tanstack/scripts/generate-reference.mjs` - the reference pages' data
  (`src/generated/reference/tokens.json`, `data-attributes.json`) and
  `src/content/docs/changelog.mdx`.

All three run from `pnpm --filter @ui-kit/docs-tanstack build` and `dev`, so a
generated file can never be older than the source it came from. Nothing generated
is edited by hand.

The data-attributes generator imports `apps/docs/src/lib/data-attributes.ts` -
the Vite app's module - because that is where the authored meanings live today.
When the Vite app retires, that module moves into a package and the import follows
it; until then the generator is the one place that knows the two apps share it.

## The docs' e2e projects

`pnpm test:e2e` runs the docs site against its built app (its own server,
`apps/docs-tanstack/server.mjs`, over `dist/`):

- `docs` (`e2e/tests/docs.spec.ts`) - the server-rendered document without
  JavaScript, the four generated reference pages, the sidebar entries and the search
  index.
- `docs-tanstack` (`e2e/tests/docs-tanstack.spec.ts`) - a component page's framework
  tabs mounting real Vue/Solid/Svelte components, `/llms.txt`, `*.md`, guides, theme.
- `docs-vite` (`e2e/tests/docs-vite.spec.ts`) - Fast Refresh on the Vite app, the one
  property that only a Vite dev server has.
