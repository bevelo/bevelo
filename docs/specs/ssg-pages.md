# Static HTML for every route (the part Next's SSG gives the reference)

Our docs are a client SPA with hash routes, so every route ships an empty shell and the markup only
exists after JavaScript runs. The reference's docs are statically generated: each URL has its HTML.
Support that.

(Context: Next.js/fumadocs cannot be installed here - the offline store has neither and the reference
repo has no node_modules. So the static generation is ours.)

## Files
- apps/docs/src/router.ts (new: path-based routing - /, /components/<name>, /guides/<slug>, /tokens,
  /data-attributes, /core-reference, /web-elements, /changelog, /sink, /authoring,
  /components/<name>/api; parse location.pathname, pushState on navigation, popstate handling, and
  keep #<name> hash links working by redirecting to the path)
- apps/docs/src/main.tsx (use the router)
- apps/docs/scripts/prerender-pages.mjs (new: jsdom + React, render the app at each route, serialise
  the whole document, write dist/<route>/index.html; the app reads the route from a global the script
  sets before render)
- apps/docs/package.json (build = vite build && node scripts/prerender-pages.mjs, plus a preview check)
- apps/docs/vite.config.ts (only if the dev server needs a history fallback; say why)

## Rules
- The prerendered HTML must be the real page: title, sidebar, content, and examples' markup from
  prerendered.json - not a splash.
- The client takes over on load as it does today; document that this is client-rendered over static
  markup (not hydration) and why (the components create their DOM on mount).
- Unknown routes get a 404 page with a link home, and dist/404.html is written.
- Trailing slashes and the asset base must work when served from a subdirectory.

## Acceptance
- pnpm --filter @ui-kit/docs build writes HTML for every route (list them with byte sizes).
- Serving dist with a static server: curl /components/button returns the page text (assert the
  component title and one example id are present); with JavaScript disabled the page reads correctly;
  client-side navigation works (CDP: click a sidebar link, URL changes, content changes, no console
  errors).

Write ONLY the files listed. Report: routes generated, byte sizes, what the static HTML contains,
and anything you could not do.