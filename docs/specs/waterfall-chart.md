# New component: waterfall-chart (the reference's waterfall)

Read /Users/milo/work/ui-sdk-repo freely (reference source; live site https://ui-sdk.dev). Sibling agents edit other files; write only yours. Adding a component touches: core component + barrel/subpath, capabilities.json, a React wrapper (the Vue/Solid/Svelte wrappers are generated from it by scripts/generate-framework-adapters.mjs), examples/src/components/<name>.tsx + generated variant files, a docs page (generated from the registry) and llms.txt (regenerated). Do those steps for your component and say what you skipped.

The reference's `waterfall` is a **distributed-trace timing chart**: rows of spans on a shared time
axis, expandable/collapsible, with a header row of time ticks, per-row labels and bars, a marker for
the selected span, and a single roving tab stop. Its stylesheet (already ported) addresses
`waterfall-axis`, `-tick`, `-cell`, `-bar`, `-mark`, `-row`, `-row-header`, `-column-header`,
`-header-row`, `-indicator`.

Our `waterfall` is a **masonry grid** (unrelated). Build the chart as a new component named
**`waterfallChart`** (`@ui-kit/core/waterfall-chart`, React `WaterfallChart`); leave the masonry one
alone.

## Files (yours)
- packages/core/src/components/waterfall-chart.ts + packages/core/test/waterfall-chart.test.ts
- packages/core/src/index.ts, packages/core/package.json, capabilities.json
- packages/react/src/waterfall-chart.tsx (+ barrel/subpath)
- examples/src/components/waterfall-chart.tsx (3 variants: a trace, collapsed rows, empty) + split.mjs
- regeneration: generate-framework-adapters.mjs, check-llms.mjs

## Data model and behaviour
- `spans`: `{ id, label, startMs, durationMs, depth, status?, children?: string[] }`; `selectedId` +
  `onSelect`; `nowMs`? no - deterministic input only (the host passes the data).
- Layout: a time scale from the data's min start to max end, a header row of ~5 ticks with formatted
  labels (use `@ui-kit/date`'s or the foundation's number formatting), one row per visible span with
  its bar positioned by percentage, indentation by depth, an expand/collapse toggle for rows with
  children, and the selected row's `mark`.
- Keyboard: one roving tab stop over rows (reuse `createRovingFocus`), Left/Right collapse/expand,
  Enter selects, Home/End first/last; `aria-role` list with `aria-selected` on the current span.
- ARIA: `role=grid`-like structure is overkill; use a list with `aria-label`, each row a
  `role=listitem` containing the label and the bar (aria-hidden because the numbers are in the label).

## Acceptance
- Tests: percentages follow the scale (assert computed widths at 3 data sets), ticks count/labels,
  collapse hides children but keeps the toggle, keyboard roving, selection, empty state.
- Live docs page with the four framework tabs; the scoreboard's `waterfall-*` names are now painted by
  this component.
- `pnpm --filter @ui-kit/core test`, `@ui-kit/react test`, docs build; report the scoreboard delta.