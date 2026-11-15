# Two primitives the sink is missing: directional geometry and locale date order

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other packages; write only your files.

Two planned sink tiles cannot be built because the primitive is missing. Add the primitives (not the
tiles - another agent builds tiles):

## 1. Directional geometry (packages/dnd/src/spatial.ts, packages/dnd/test/spatial.test.ts)
- `nearestInDirection(candidates, from, direction, options?)` - the closest candidate in a compass
  direction, using the reference kit's rule: project onto the direction axis, require a positive
  component, prefer the smallest weighted distance (perpendicular offset penalised), stable ties.
- `spatialMove(candidates, currentId, key)` - map ArrowUp/Down/Left/Right (and Home/End within a
  row when a `row` option is given) to the next id, returning undefined when nothing is there.
- Export from the package barrel and add a subpath; capability registry entry `dnd.spatial`.
- Tests: straight lines, diagonals, ties, empty and single candidate, disabled candidates skipped via
  a predicate option, RTL (Left/Right swap) and grid wrap behaviour decided and pinned.

## 2. Locale date order (packages/date/src/pattern.ts, packages/date/test/pattern.test.ts)
- `dateOrder(locale)` - the field order a locale writes (e.g. en-US mdY, en-GB dmY, ja yMd, hu yMd)
  derived from `Intl.DateTimeFormat(locale).formatToParts` on a known date (no shipping a table).
- `parseDateInput(text, locale)` / `formatDateInput(civil, locale)` - tolerant parsing and output in
  the locale's order, with separators, 2-digit years (windowed), invalid input reported by returning
  undefined (never throwing).
- Export from the barrel and add a subpath; capability `date.locale-order`.
- Tests: several locales incl. RTL, ambiguous inputs (01/02/2024), invalid dates, leap day, 2-digit
  years, round-trip format->parse for every supported locale sample.

## Acceptance
- `pnpm --filter @ui-kit/{dnd,date} typecheck` and their suites pass twice; the workspace `pnpm
  typecheck` and `pnpm capabilities` pass (update capabilities.json - it is yours this round).
- Report: the rules you implemented, the locale samples, what you could not do.