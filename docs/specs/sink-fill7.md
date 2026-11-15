# Planned tiles: motion, drag and language

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

26 planned sink tiles remain. Their recorded blockers predate several primitives that now exist
(grid focus, spatial move, gesture recognizer, multi-container drag, reorder maths, timeline model,
autoscroll, roving engine, content slots). Before writing any new primitive, **test whether the tile
can be built by composing what exists** - most can. Only add a primitive when a demo genuinely
cannot be expressed.

Tiles are `apps/playground/src/tiles.tsx` + `apps/playground/src/styles.css`; update
`e2e/tests/playground.spec.ts` numbers if the planned count changes (numbers only).

## Group(s) for you:

- motion-board / motion-swipe / motion-color / motion-tags / motion-lasso / motion-dates /
  motion-pull / motion-radial
- language-sheet / language-words

Read the reference tiles at /Users/milo/work/ui-sdk-repo/apps/docs/app/sink/tiles/{motion,language}.tsx.
The gesture recognizer (tap/long-press/swipe/pinch), the multi-container maths, reorder helpers,
autoscroll, the timeline model and the spring easing are all in the kit now - most of these demos are
composition. For the two that need a text grid (`language-sheet` cell range, `language-words` keep
focus while typing), a small pure helper is acceptable if you keep it in
packages/core/src/foundation/ with tests.

Same rules: real interaction, uses tags, planned entries removed, total 115, CDP assertion per tile,
screenshots under /tmp/sink-fill7/.