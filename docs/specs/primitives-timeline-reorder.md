# Primitives for the remaining planned tiles, then fill a batch

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

34 planned tiles remain. Several need primitives this kit lacks. Add the two most reusable, then
fill the tiles they unlock (tiles: apps/playground/src/tiles.tsx + styles; primitives: below).

## 1. Timeline zoom and scrub (packages/motion/src/timeline.ts + test)
A small, time-driven timeline model the UI can scrub and zoom:
- `createTimeline({ durationMs, zoom, panMs })` with `scale()`, `offset()`, `timeAt(x)`,
  `xAt(time)`, `zoomTo(factor, anchorX)`, `panTo(ms)`, `setDuration(ms)`.
- Pure maths (no DOM, no clock); clamping rules documented (zoom 1..40, pan within [0, duration]).
- `@ui-kit/motion/scrub` style: export from the barrel and a subpath; capability `motion.timeline`.

## 2. Reorderable list maths (packages/dnd/src/reorder.ts + test)
- `reorder(items, from, to)`, `moveWithin(rects, from, to)` (transforms for the moved and displaced
  items), `dropIndexAt(rects, point, axis)` with the midpoint rule.
- Export from the barrel + subpath; capability `dnd.reorder`.

## 3. Tiles to fill with them (and with what already exists)
Pick the feasible ones from the remaining planned list (read apps/playground/src/tiles.tsx):
`motion-timeline`-style zoom/scrub tile, `drag-timeline`/`drag-patch`/`drag-band`-style reorder tiles,
`collections-*` tiles that only needed a scroller, `overlays-*` that need a compound menu, and any
`reference-*` that maps to what exists. Real interaction, uses tags updated, planned entry removed,
counts stay 115. Update e2e/tests/playground.spec.ts numbers if the planned count changes (that file
is yours for the numbers only).

## Acceptance
- primitives: their suites pass twice, capabilities validate, coverage gates pass.
- tiles: typecheck + build, CDP assertion per tile, screenshots under /tmp/sink-fill5/.
- Report: primitives' rules, tiles filled, what stays planned and what primitive each still needs.