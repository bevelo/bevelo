# Sink: third batch, and the coverage threshold for every package

Network works; install with `pnpm add`, never `--offline`.

## Part 1 - sink (files: apps/playground/src/tiles.tsx, apps/playground/src/styles.css)
115 tiles: 60 built, 55 planned. Fill the next batch the kit can express (read the reference tiles at
/Users/milo/work/ui-sdk-repo/apps/docs/app/sink/tiles/*.tsx). Candidates: overlays-deploys (a status
list with menus), overlays-inbox (list + reading pane with resizable), collections-reading-goal
(progress + rating + number-input), collections-folder-import (file-input + tree), motion-stickies
(drag + motion), motion-frame (resizable canvas frame), drag-timeline (timeline + dnd),
language-typeahead (combobox + virtual list), language-keyboard (shortcut sheet from the real
registry), forms-promo (input + otp?), language-map/parse-date (skip if no primitive - say why).
Same rules as before: real interaction, uses tags updated, planned entry removed, counts 115.

## Part 2 - coverage
- scripts/coverage.mjs (new: runs `vp test run --coverage` for every package that has a test suite,
  prints one table per package, and enforces the thresholds from a JSON file)
- coverage.json (new: per-package thresholds; core 90/80/90/90 as today, others set from the
  measured number minus a small margin, never below 60)
- package.json (root: `pnpm coverage` uses the script; `pnpm verify` stays as it is)
- packages/*/vite.config.ts (edit configs only where coverage needs enabling; the core one already
  has it)

## Acceptance
- sink: typecheck + build twice, counts updated, CDP assertions per new tile, screenshots light+dark
  under /tmp/sink-fill3/.
- coverage: `pnpm coverage` prints a table for every package and exits 0; lowering a threshold makes
  it exit 1 (prove it once, then restore). Report the per-package numbers.

Write ONLY the files listed. Report: tiles filled, thresholds, evidence.