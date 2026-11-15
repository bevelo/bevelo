# Sink: fill the taxonomy, leave the unimplemented ones as planned empties

The reference sink has about 100 tiles; ours has 42 because the rest need primitives this kit does
not have. The decision: leave the missing ones in place, empty, marked as planned, fill them later.

## Files
- apps/playground/src/tiles.tsx (edit: add the planned tiles)
- apps/playground/src/styles.css (edit: the planned-tile look)
- apps/docs/src/pages/Sink.tsx (edit: one line of copy saying planned tiles mark what is not built)

## What to add
- A planned state on Tile: the same frame (title, family, blurb, uses tags) with a quiet empty stage
  and a small planned badge; no error boundary, no interactive content.
- Every family gets the reference's remaining tiles as planned entries, with the reference's titles
  where you can identify them (read /Users/milo/work/ui-sdk-repo/apps/docs/app/sink/tiles/*.tsx for
  the list). Do not invent component names we have; the point is that the taxonomy is visible.
- A filter option for planned tiles, and the count line shows total tiles and how many are planned.

## Acceptance
- pnpm --filter @ui-kit/playground typecheck && pnpm --filter @ui-kit/docs typecheck && pnpm build.
- Screenshot light and dark under /tmp/sink-placeholders/ showing planned tiles mixed with real ones.
- The filter counts are correct (assert by clicking the planned chip in CDP).

Write ONLY the files listed. Report: tiles added, which reference tile each corresponds to.