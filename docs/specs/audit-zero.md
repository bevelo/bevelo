# Drive the visual audit to zero

Read /Users/milo/work/ui-sdk-repo freely. Network works. Dev servers may be running (5321 docs, 5320 playground, 5323 vite); a build may kill them, that is fine.

`node scripts/audit-visuals.mjs` measures every component page (65 routes, 287 figures, 4 combinations
each) and records **68 failures across 5 components**. It is the objective test for this batch: fix the
causes, re-run it, and the number must fall to (near) zero. Its frontmatter carries the baseline;
`--update-baseline` lowers it once the fixes land.

## Root causes the audit already names

1. **timeline / horizontal (16 rows) and /times (8)** - the horizontal item grid collapses
   (`grid-auto-columns: 1fr` inside a shrink-to-fit parent), so title, status and description paint over
   each other. Fix in `packages/styles/src/base.css` (timeline section) and/or the ported
   `examples/styles/components/timeline.css`.
2. **waterfall / gap (24 rows) and resizable / basic + constraints (16)** - rules like
   `.stack:has(> [data-slot=waterfall]) { width: 36rem }` do not match because the React adapter wraps
   each kit component in its own container div. Two ways to fix, pick the honest one and write it down:
   (a) make the example frame the reference's shape (`[data-example] > [data-example-content] > …`) and
   give the adapter's container `display: contents`, so layout-wise nothing is added; or (b) adapt those
   `:has(> [data-slot=…])` rules to accept the wrapper (`:has(> :is([data-slot=x], div > [data-slot=x]))`).
   Whichever you choose, `waterfall` and `resizable` examples must lay out at the intended width.
3. **pagination / siblings @390 (2) and button-group / formatting @390 (2)** - a nowrap row with no
   small-screen strategy; give it wrap or horizontal scroll inside the stage.

## Files (yours)
- apps/docs-next/src/components/{example,framework-tabs}.tsx (only the frame/content wrapper)
- apps/docs-next/src/app/global.css (only the frame rules)
- examples/styles/base.css and examples/styles/components/{timeline,waterfall,resizable,pagination,button-group}.css
- packages/styles/src/base.css (timeline horizontal section only)
- docs/VISUAL-AUDIT.md + docs/visual-audit/ (regenerated)

## Acceptance
- `node scripts/audit-visuals.mjs` twice: failure count 0 (or list what remains and why it is
  acceptable); update the baseline. `--self-test` must still fire all four checks.
- The reference's example frame rules (`[data-example]`, `[data-example-content]`) still hold; do not
  break the four framework tabs.
- `pnpm --filter @ui-kit/docs-next build` twice; screenshots of timeline, waterfall, resizable,
  pagination and button-group after the fix (/tmp/audit-fix/).
- Report: what each failure was, the fix, and the new count.