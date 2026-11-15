# docs-next v2: framework tabs, llms export, OG images, section tree

Network works now (verified). Install what you need with `pnpm add` inside your package - never
--offline. Sibling agents edit other packages; write only your files.

apps/docs-next is a working Next.js 16 + fumadocs site (74 routes). The reference site additionally
has: a framework switcher and per-framework sections (`/for/[framework]`), `llms.txt` and `.md`
exports of every page, OpenGraph images generated per route, and a section tree in the sidebar.
Add those.

## Files (all under apps/docs-next unless noted)
- src/app/llms.txt/route.ts (static text: the site map in the shape llms.txt expects; reuse the
  content registry)
- src/app/docs/[[...slug]]/page.tsx + src/lib/source.ts (a `.md` route per page: `/docs/<slug>.md`
  returns the page's source, `text/markdown`)
- src/app/og/[...]/route.tsx + src/lib/og.tsx (an OG image per route using next/og's ImageResponse:
  title, the ui-kit wordmark, the section; deterministic, no network fonts - use a system font stack)
- src/app/for/[framework]/page.tsx (+ components/framework-tabs.tsx): a framework section with the
  same component list; tabs read the per-framework example files under examples/components/<name>/
  <framework>/ if they exist (another agent is generating them), else show React and say so
- src/lib/section-tree.ts + the sidebar: group components by family (forms, overlays, collections,
  navigation, date, data, layout) - derive the families from a small table you add in the file
- next.config.mjs (only if a route needs config)

## Rules
- `next build` must pass and the new routes must be statically generated where the reference's are
  (llms.txt and OG can be dynamic; say which and why).
- Do not touch apps/docs (the Vite site) or packages.

## Acceptance
- `pnpm --filter @ui-kit/docs-next build` twice; report the route list.
- `curl` the built server (or `next start`) for `/llms.txt`, `/docs/components/button.md` and
  `/og/components/button` - assert content-type and a non-empty body; screenshots for `/for/react`
  and a component page with tabs under /tmp/docs-next-v2/.
- Report: routes added, what each reference file it came from, what is still missing.