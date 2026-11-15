# docs-next: every variant, not one per component

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

A component page currently shows one ported variant. The examples registry has 277 variants; each
should appear with framework tabs where a port exists.

## Files (apps/docs-next)
- src/components/example.tsx + src/lib/framework-live.ts (tabs for every variant, not just the
  ported one; variants without a port stay React-only, plainly)
- src/app/docs/[[...slug]]/page.tsx (render every variant of the component, in registry order)
- src/app/for/[framework]/components/[name]/page.tsx (same, framework-first: the framework's tab
  active, React as the fallback tab)
- scripts/generate-content.mjs (the generated MDX gains a marker per variant so the page renders the
  full list; keep the generated files small)

## Rules
- No new dependencies; the framework mounting path stays as it is (compiled modules, mount in an
  effect).
- `next build` must stay under a few minutes and prerender as before (331 routes; the count may grow
  if you add per-variant pages - say how many and why).

## Acceptance
- `pnpm --filter @ui-kit/docs-next build` twice; Playwright: a component page shows every variant of
  that component, each with its tabs; screenshots under /tmp/docs-next-variants/.
- Report: variants per page, build time, what could not be shown.