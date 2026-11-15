# The 14 missing React subpaths, and a parity + migration doc

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

The reference's `@ui-sdk/react` exports 14 helper subpaths ours does not: `async-options`, `color`,
`date`, `gesture`, `image`, `number`, `overlays`, `preferences`, `shortcuts`, `text-match`, `agent`,
`observe`, `history` (plus `primitive`, which another agent owns - do not touch it).

## Files
- packages/react/src/{async-options,color,date,gesture,image,number,overlays,preferences,shortcuts,text-match,agent,observe,history}.tsx|ts
  (thin React-facing re-exports of what already exists: `@ui-kit/core`'s gesture recognizer, foundation
  color/number/image/text helpers, `@ui-kit/date` formatting and locale order, `@ui-kit/shortcuts`,
  core's agent snapshot/act, core's observe? and history - if a capability genuinely does not exist,
  export the smallest honest thing (or omit the subpath and say why in the report))
- packages/react/package.json (the subpath entries; merge around the ./primitive entry another agent adds)
- packages/react/test/subpaths.test.ts (new): every subpath resolves and its exports are callable/typed
- docs/specs/../docs/REACT-PARITY.md (new, at the repo root's docs/): a table of the reference's React
  surface vs ours, what is 1:1, what is renamed, what is missing, and a short migration recipe
  (import -> component -> props -> render) with worked examples
- apps/docs/src/content/react-parity.mdx (a docs page that renders the same table and the examples,
  reachable from the docs sidebar) + apps/docs/src/pages/... only if the page list needs an entry

## Rules
- Thin re-exports only: no behaviour duplicated, no second implementation. If something is genuinely
  absent, say so in REACT-PARITY.md instead of inventing an API.
- The docs build must stay green (`pnpm --filter @ui-kit/docs build`) and the llms check may need the
  page registered.

Verify: `pnpm --filter @ui-kit/react test` and typecheck; `pnpm --filter @ui-kit/docs typecheck &&
build` twice; `pnpm check:exports`. Report the table and the honest gaps.