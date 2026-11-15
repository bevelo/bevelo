# Parts, documented and proven from React

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only your files.

Another agent is giving the slider, progress and meter real part elements (track/fill/thumb,
track/bar/value) and moving their CSS. Once that lands, prove the React side and document it.

## Files (yours)
- packages/react/test/primitive.test.tsx (add to the existing file; do not rewrite it)
- docs/REACT-PARITY.md (the parts section + the component/part table)
- apps/docs/src/lib/data-attributes.ts (the per-component part names, if that file lists them)
- apps/docs/src/content/react-parity.mdx (a short part example, matching the doc)

## Work
- After the core change: a React test that takes over a slider's `thumb` with `usePart("thumb")` and
  asserts (a) the host element keeps role/aria from the kit, (b) dragging it changes the value
  through the kit, (c) the value change moves the thumb's inline offset, and (d) the fill's width
  follows. Same for a progress `bar` (a host-rendered bar keeps `data-part` and the width updates).
- Update the part tables: which component exposes which part names, now including slider
  (track/fill/thumb), progress and meter (track/bar/value).
- Keep the docs build green; the llms check may need no change (no new page).

## Acceptance
- `pnpm --filter @ui-kit/react test` and typecheck twice; `pnpm --filter @ui-kit/docs build`.
- Report the exact part table and anything the primitive layer still cannot do.