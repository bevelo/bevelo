# Fill planned sink tiles with real demos

The sink now carries 115 tiles: 42 built, 73 planned (named and framed, empty). Replace a first
batch with real demos, choosing the ones this kit's primitives can actually express today - do not
fake a demo whose primitive is missing (those stay planned).

## Files
- apps/playground/src/tiles.tsx (edit: move chosen planned entries into the built list)
- apps/playground/src/styles.css (only what the new demos need)

Read /Users/milo/work/ui-sdk-repo/apps/docs/app/sink/tiles/*.tsx for what each reference tile was;
read packages/{core,motion,dnd,virtual,date}/src to know what exists. Candidate batch (implement the
ones you can, drop the rest and say why):

1. **motion-canvas** - a small canvas-like surface where selecting a shape animates its properties
   with `@ui-kit/motion`'s animate; use a resizable panel + slider for one property.
2. **motion-scrub** - a scrubbable playhead: slider drives a sampled animation timeline built with
   `sampleFrames`/`animate`, with a play/pause toggle.
3. **drag-windows** - two movable, resizable mini windows: `resizable` + `@ui-kit/dnd` pointer sensor
   for the position.
4. **drag-lasso** - a marquee selection over a grid of items: pointer drag from `@ui-kit/dnd`,
   `rectIntersection` from the collision helpers to compute what is selected.
5. **collections-ten-thousand** - a virtual list of 10,000 rows with `virtual-list` and a jump-to
   input, proving the window maths.
6. **language-shortcuts** - a shortcut sheet built from `@ui-kit/shortcuts`'s `list()` with a scope
   toggle, showing the real registry rather than a static table.
7. **forms-cabin / forms-bags / forms-room-type** - small stepper/segmented/select composites with a
   live summary, using number-input, segmented-control, select and toggle-group.

For each: a real interaction (not a screenshot), the tile's uses tags updated to the primitives it now
actually uses, and a `planned: false` entry removed from the planned list.

## Acceptance
- `pnpm --filter @ui-kit/playground typecheck && pnpm --filter @ui-kit/docs typecheck && pnpm build`.
- Tile counts update (built up by N, planned down by N) and the Planned chip still filters correctly.
- CDP assertions per new tile that the interaction changes the DOM (e.g. lasso selection adds
  `data-selected`, the scrub moves a playhead, the virtual list jumps).
- Screenshots light and dark under /tmp/sink-filled/, listing which tiles moved from planned to built.

Write ONLY the files listed. Report: tiles filled, tiles still planned with the reason, assertions.