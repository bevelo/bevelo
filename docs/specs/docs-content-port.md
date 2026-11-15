# Port the reference docs' content features (no Next.js available)

IMPORTANT CONTEXT (measured, not assumed): the reference docs app runs Next.js 16 + fumadocs +
tailwind + lucide + phosphor, and **none of those packages exist in the offline store**
(verified with `pnpm add next --offline`, `@mdx-js/mdx`, `markdown-it`, `react-router-dom`,
`fuse.js` — all missing). A literal copy of `apps/docs` cannot build here. What CAN be ported is
the substance: the pure-TypeScript libs, the page features, and the content. Port those into the
existing Vite app, keeping the reference's structure and naming as closely as the stack allows.
Read the reference files at /Users/milo/work/ui-sdk-repo/apps/docs (lib/, components/, app/,
content/) before writing, and say in your report which file each port came from.

## Files
- apps/docs/src/lib/search.ts (port of lib/search.ts: the index the app builds from the registry +
  guides, and the scoring search — their algorithm, adapted; no dependency)
- apps/docs/src/lib/markdown.ts (port of lib/page-markdown.ts + section-markdown.ts: the subset of
  markdown the content uses — headings, lists, code fences, inline code/bold/links — rendered to
  plain objects the app renders; port their handling, do not invent a dialect)
- apps/docs/src/lib/tokens.ts (port of lib/css-variables.ts + plain-tokens.ts: parse
  packages/styles/src/tokens.css into a table of name/value/theme so a **Tokens page** can show the
  real declarations)
- apps/docs/src/lib/reference.ts (port of lib/reference-rows.ts + type-tables: rows for a component's
  props from the core prop schema — name, kind, default, required — which the API section already
  builds inline; centralise it and reuse)
- apps/docs/src/content/guides.ts (the five existing guides from src/guides.tsx become markdown
  content parsed by lib/markdown.ts; keep the same slugs)
- apps/docs/src/pages/{Tokens,DataAttributes,CoreReference,WebElements,Changelog}.tsx (new pages)
- apps/docs/src/main.tsx (routes for the new pages + TOC on component pages)
- apps/docs/src/styles.css (only what the new pages need)

## What each new page shows (content, not scaffolding)
- **Tokens**: every `--ui-*` token from tokens.css, grouped by family, with its light value, dark
  value (parse the `light-dark()` pair) and a swatch for colours. This is the page a host reads to
  theme the kit.
- **Data attributes**: the `data-*`/`aria-*` contract per component family (state, parts, direction),
  authored as data in `src/lib/data-attributes.ts` from what the components actually emit (read the
  component sources; do not invent attributes).
- **Core reference**: the packages and the modules each exports (`@ui-kit/core` barrel + subpaths),
  ported from lib/core-exports.ts, generated at build time by reading the package manifests/index.
  Do not hand-maintain a list that can drift.
- **Web elements**: the custom-element API of `@ui-kit/web` (tag, attributes, properties, events) for
  the components that define one, ported from lib/element-definitions.ts + custom-elements.ts.
- **Changelog**: rendered from the repo's CHANGELOG.md via lib/markdown.ts.

## Acceptance
- `pnpm --filter @ui-kit/docs typecheck && pnpm build` twice.
- Screenshots (headless Chrome, light+dark) of Tokens, Data attributes, Core reference, Changelog
  under /tmp/docs-port/, listed in the report.
- Search: typing a query in the header ranks the right component first (assert in CDP for three
  queries) and the scoring is unit-testable (a small `test` is fine if the app has a test setup; if
  not, assert in the CDP script and say so).

Write ONLY the files listed. Report: which reference file each module came from, what you could not
port and why.