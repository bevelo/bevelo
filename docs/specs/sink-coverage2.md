# Sink batch four, and coverage in the gate

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other packages; write only your files.

## Part 1 - sink (apps/playground/src/tiles.tsx + styles)
115 tiles: 70 built, 45 planned. Fill the next batch the kit can express now. A sibling agent is
adding `nearestInDirection`/`spatialMove` to @ui-kit/dnd and `dateOrder`/`parseDateInput` to
@ui-kit/date - if they land during your run, use them for `language-map` and `language-parse-date`;
otherwise leave those two planned and say why. Candidates: overlays-quick-keys, overlays-tokens
(token-input + cards), collections-credits (resizable + scroll), collections-new-releases (carousel
+ cards), motion-day/palette (segmented + motion), drag-band (dnd sensors + list), language-seats
(grid + roving), language-stops (timeline + combobox), reference-* remaining. Same rules as before.

## Part 2 - coverage in the gate
- package.json (root): `pnpm verify` gains `pnpm coverage` at the end, and a `verify:full` that is
  verify + e2e + build of docs-next? Decide and document (verify must stay under ~6 minutes; measure
  and report).

## Acceptance
- sink: typecheck + build twice, counts updated in the page, e2e counts updated if they change
  (e2e/tests/playground.spec.ts is yours this round for the numbers only), CDP assertions per new
  tile, screenshots under /tmp/sink-fill4/.
- verify: `pnpm verify` twice, report the wall time before/after adding coverage.

Report: tiles filled, timing, what stays planned.