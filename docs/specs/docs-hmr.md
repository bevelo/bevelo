# True HMR for content

Editing a `.mdx` file reloads the page. React Fast Refresh is not a dependency, but the docs app is
a small hand-rolled React app: it can swap content in place without a reload if the content is state
and an HMR boundary is installed around the route.

## Files
- apps/docs/src/hmr.ts (new: the boundary — `import.meta.hot` accept handlers, a registry of content
  modules and listeners, and a `bump()` the app subscribes to)
- apps/docs/src/main.tsx (content views subscribe; the router re-renders on bump; the boundary is
  installed once)
- apps/docs/src/content/guides.ts (expose the raw modules to the boundary instead of compiling once
  at module load; keep the public API identical so search.ts and the pages do not change)
- apps/docs/vite.config.ts (only if the plugin's `handleHotUpdate` must stop full-reloading: send the
  update and accept it in the boundary)

## Behaviour
- Editing a guide or the authoring page updates the rendered text in place, keeping scroll position
  and open panels; the console stays clean.
- Editing the mdx compiler or a scope component still reloads (that is a code change, not content).
- Production build is unaffected: the boundary code is dev-only (`import.meta.hot` guarded), and the
  static prerender must keep working.

## Acceptance
- Over CDP against the dev server: open a guide, append a sentence to its `.mdx`, wait, assert the
  sentence appears **without** a navigation (`performance.navigation` reload count unchanged, or a
  window marker set before the edit still present), console clean; revert and assert it disappears.
- `pnpm --filter @ui-kit/docs typecheck && pnpm build` twice.

Write ONLY the files listed. Report: how the boundary works, the CDP evidence, what still reloads and
why.