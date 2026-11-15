# Consolidate table, calendar and tree-grid onto the grid focus engine

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

`createGridFocus` (packages/core/src/engines/grid.ts) is the two-axis roving engine. table,
calendar and tree-grid each still hand-roll their roving/tab-stop logic, which is where the
duplication and the one-off bugs live. Migrate them, behaviour-preserving.

## Files
- packages/core/src/components/{table,calendar,tree-grid}.ts (use the engine; keep every public prop,
  attribute and keyboard behaviour identical, including the roving priority rules: focused row ->
  first selected -> first row; calendar keeps day/week/month clamping)
- packages/core/test/{table,calendar,tree-grid}.test.ts (existing tests must pass unchanged; add the
  tests that pin the migration: one tab stop, arrows/Home/End/PageUp/PageDown, disabled skipping,
  and - for calendar - that the engine's RTL/wrap options are what the calendar documents)

## Rules
- The engine is DOM-free: the component maps `engine.index()` to its row/cell elements. If an engine
  gap shows up (e.g. the calendar needs week-row clamping that the engine cannot express), extend
  grid.ts minimally, with tests, rather than bending the component back to hand-rolled logic.
- No behaviour change is allowed: the existing suites are the contract.
- Coverage for the three components must not fall below the package gate.

## Acceptance
- `pnpm --filter @ui-kit/core test` and typecheck pass twice; `pnpm coverage` passes.
- Report: which hand-rolled logic each component lost, engine gaps you had to fill, lines removed.