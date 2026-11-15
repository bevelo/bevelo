# Grid focus engine, and one date-order implementation

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

## Files
- packages/core/src/engines/grid.ts (new) + test/grid.test.ts (>= 16 tests) + core barrel/subpath +
  capabilities entry `core.grid-focus`
- packages/date/src/format.ts (make its private numericOrder delegate to dateOrder from pattern.ts)
- packages/date/test/format.test.ts (only if a test needs to change; the behaviour must not)

## createGridFocus
The roving engine handles one axis and a list. A grid needs two: arrow keys move in both axes,
Home/End work per row, PageUp/PageDown jump rows, and the tab stop stays a single cell.

    createGridFocus({ columns: () => number, rows: () => number, wrap?: boolean, rtl?: boolean })
      .focus(row, column)        // programmatic
      .move(key, { rtl? }): { row, column } | undefined
      .index(): number           // row * columns + column, the single tab stop
      .setActive(index): void
      .key(key): boolean         // true when the key was handled

Rules to pin: Left/Right stay in the row unless `wrap`; Up/Down stay in the column; Home/End go to
the row's ends (Ctrl/Cmd + Home/End to the grid's ends); PageUp/PageDown move by a page of rows;
RTL swaps Left/Right; a disabled predicate can be passed as an option and skipped cells are passed
over in the movement direction; an empty grid reports index -1.

Then use it in the `language-seats` sink tile instead of the tile's own up/down handler -
apps/playground/src/tiles.tsx is yours for that one tile only (and its CSS block).

## Acceptance
- `pnpm --filter @ui-kit/core test` and typecheck pass; capabilities validate (44 owned).
- The seats tile moves with all four arrows and keeps one tab stop (CDP assertion in your report).
- `pnpm coverage` still passes for core and date.
- Report: the engine's rules, how the tile now uses it, the dedupe in format.ts.