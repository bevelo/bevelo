# dnd.modifiers — the modifier chain

docs/LIBRARY-PARITY.md lists `dnd.modifiers` as absent with the note "a modifier is a pure rect
transform and belongs next to geometry". This is that file.

## Files
- packages/dnd/src/modifiers.ts (new)
- packages/dnd/test/modifiers.test.ts (new, >= 14 tests)

Read packages/dnd/src/geometry.ts and packages/dnd/src/sensors.ts first so the shapes match
(Rect, delta, the session state the sensors produce).

## API
- type Modifier = (state: ModifierState) => { x: number; y: number } where ModifierState is
  { point: { x, y }, delta: { x, y }, rect: Rect, viewport: { width, height }, bounds?: Rect }.
- restrictToWindow(padding = 0): Modifier — keeps the dragged rect inside the viewport.
- restrictTo(rect: Rect): Modifier — keeps it inside a given rect.
- snapToGrid(grid: number | { x: number; y: number }): Modifier — rounds the position to the
  nearest multiple.
- axisLock(axis: "x" | "y" | "none"): Modifier — freezes one axis ("none" is the identity).
- createModifierschain? no: `applyModifiers(modifiers: readonly Modifier[], state: ModifierState):
  { x, y }` — applies them in order, each receiving the previous result (documented order
  sensitivity), and `withModifiers(sensors, modifiers)` wrapping a sensor set so the modifier
  chain runs before the drop target is resolved.
All functions pure; no DOM reads except the viewport default, which the caller passes in.

## Tests
Each modifier independently (inside/outside the bounds, padding, negative coordinates, grid
rounding including .5 cases, axis lock both axes and none), the identity behaviour with an
empty chain, order sensitivity (snap-then-restrict differs from restrict-then-snap), and
`withModifiers` running the chain before target resolution.

Write ONLY the files listed. Never edit package.json of another package, root configs, another
package's index.ts, capabilities.json, or another agent's files. No new dependencies (offline).
A hanging test is your bug. No console/process debug output in committed code.
Report: files, tests added, decisions, deviations, anything you could not do and why.