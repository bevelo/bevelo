# The real docs app: Next.js + fumadocs, ported

IMPORTANT: the machine HAS network access (verified: registry returns 200, `npm view react` works).
The earlier 'offline' claim was wrong. `next`, `fumadocs-core`, `fumadocs-mdx`, `fumadocs-ui`,
`geist`, `lucide-react`, `tailwindcss`, `@tailwindcss/postcss` are already installed in
apps/docs-next. Do not pass --offline; install more inside that package if you need it.

The reference kit's docs app is Next.js 16 + fumadocs. This batch builds the same thing for ui-kit in
a new workspace app, next to the existing Vite docs (which keeps working until the new one is better).

## Files (apps/docs-next)
- next.config.mjs, tsconfig.json, postcss.config.mjs, src/app/{layout.tsx,page.tsx,global.css}
- src/app/docs/[[...slug]]/page.tsx + layout (fumadocs page tree over the content)
- src/app/api/search/route.ts (fumadocs search) or a client search if simpler
- src/content/docs/*.mdx (start with: overview, getting started, styling, keyboard and focus,
  server rendering, accessibility, and one page per component family - generated from the ui-kit
  registry: the component's title, description, keyboard table, notes and live examples)
- src/lib/source.ts (fumadocs loader over src/content/docs)
- src/components/{example.tsx,component-table.tsx,props-table.tsx} (live example frame using
  @ui-kit/react, and the prop table from the component's runtime schema)

Port the reference's structure: read /Users/milo/work/ui-sdk-repo/apps/docs (app/layout.tsx,
app/docs/[section]/*, lib/pages.ts, lib/section-tree.ts, components/docs-page.tsx, sidebar.tsx,
search.tsx, code.tsx, copy-button.tsx, type-tables.tsx) and adapt it to @ui-kit. Content must be
generated from the ui-kit registry where possible (61 components, 277 examples) so it cannot drift.

## Rules
- `next build` must pass (static export where the reference does it).
- Live examples: `@ui-kit/react` components mounted in client components; the examples registry is
  imported from `@ui-kit/examples`.
- Do not break the existing apps: only write inside apps/docs-next (plus a workspace entry if pnpm
  needs it - the package.json is already there).

## Acceptance
- `pnpm --filter @ui-kit/docs-next build` succeeds and prints the route list; the static output
  contains the component pages with their real markup.
- Screenshots of the home page, a component page and a guide (light+dark) under /tmp/docs-next/.
- Report: routes, which reference files each module came from, what fumadocs gives that our Vite
  docs does not, and anything you could not port.