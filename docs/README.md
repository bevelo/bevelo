# Documentation

The docs site is **apps/docs-tanstack**: a TanStack Start app (Vite under the hood) with
fumadocs, server-rendering one page per route. It is what `pnpm run docs` starts:

```sh
pnpm run docs      # the docs site, http://localhost:5322
```

(`pnpm docs` on its own is pnpm's own command - `pnpm docs <package>` opens a
package's page - so the script is reachable as `pnpm run docs`, or as
`vp run --filter @ui-kit/docs-tanstack dev`.)

## Why this app

The repo grew three docs surfaces over time: its own Vite site (`apps/docs`), a
Next + fumadocs port (`apps/docs-next`), and then a TanStack Start port of the
same pages. Two docs sites for one kit means two copies of every page and two
places for a fact to go stale, and Next was the heaviest build in the repo for
what it served, so both predecessors are deleted: the TanStack app is the docs
site. It is the one with server-rendered HTML for every route, a search index
built from the same source the pages render, `.md` pages and `llms.txt` for
agents, live Vue/Solid/Svelte examples next to the React one, and one content
file per page.

## What the app owns

| surface | how it is produced |
| --- | --- |
| component pages | `scripts/generate-content.mjs` from `@ui-kit/examples` + `@ui-kit/core`: every variant, its framework tabs, keyboard table, notes and API table, so a page cannot drift from the component |
| guides | authored MDX in `src/content/docs` |
| Tokens | `scripts/generate-reference.mjs` parses `packages/styles/src/tokens.css` |
| Data attributes | `scripts/data-attributes.ts` holds the authored meanings and per-component list; `scripts/parts.mjs` derives the `data-part` table from `packages/core/src/components`, and the generator turns both into `data-attributes.json` |
| Web elements | derived at build time from each component's runtime prop schema and the adapter's naming rules |
| Changelog | `CHANGELOG.md` converted to MDX by the generator, so the page is the file |
| Guides index, `llms.txt`, `*.md`, OG images, search | route handlers over the same source |
| `docs/REACT-PARITY.md` part table | `scripts/parts.mjs` rewrites the block between its `parts:begin`/`parts:end` markers on every generate |

## The sink gallery

The bento grid of small interfaces (`apps/playground/src/tiles.tsx`, a 278 KB
module that imports `@ui-kit/dnd`, `@ui-kit/motion`, `@ui-kit/shortcuts` and its
own 90 KB stylesheet) lives in the playground only
(`pnpm playground`, http://localhost:5320). The old Vite docs page was a two-line
wrapper over the same tiles; importing another app's source plus its global
stylesheet into the docs app's server bundle was never a clean move, so the
docs site does not embed it. Porting it means extracting the tiles into a
package - the honest next step, and the one gap.

Everything a reader needs is a fumadocs page: component pages with live
examples, guides, tokens, data attributes with the generated parts table, web
elements, changelog, search, keyboard tables and props.

## How a page is generated

- `apps/docs-tanstack/scripts/parts.mjs` - the `data-part` contract: writes
  `scripts/parts.generated.ts` and the table in `docs/REACT-PARITY.md`.
- `apps/docs-tanstack/scripts/generate-content.mjs` - component pages and
  `registry.json`.
- `apps/docs-tanstack/scripts/generate-framework-examples.mjs` - the compiled
  Vue, Solid and Svelte adapters for the framework tabs.
- `apps/docs-tanstack/scripts/generate-reference.mjs` - the reference pages'
  data (`src/generated/reference/tokens.json`, `data-attributes.json`) and
  `src/content/docs/changelog.mdx`.

All four run from `pnpm --filter @ui-kit/docs-tanstack build` and `dev`, so a
generated file can never be older than the source it came from. Nothing
generated is edited by hand.

## The docs' e2e projects

`pnpm test:e2e` runs the docs site against its built app (its own server,
`apps/docs-tanstack/server.mjs`, over `dist/`):

- `docs` (`e2e/tests/docs.spec.ts`) - the server-rendered document without
  JavaScript, the generated reference pages, the sidebar entries and the search
  index.
- `docs-tanstack` (`e2e/tests/docs-tanstack.spec.ts`) - a component page's
  framework tabs mounting real Vue/Solid/Svelte components, `/llms.txt`, `*.md`,
  guides, theme.

The suite's Fast Refresh project went away with the Vite docs app it tested:
the fumadocs app is the only docs surface, and its dev server is exercised by
`pnpm run docs` rather than by a browser test.
