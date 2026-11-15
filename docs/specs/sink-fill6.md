# Planned tiles: overlays and collections

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

26 planned sink tiles remain. Their recorded blockers predate several primitives that now exist
(grid focus, spatial move, gesture recognizer, multi-container drag, reorder maths, timeline model,
autoscroll, roving engine, content slots). Before writing any new primitive, **test whether the tile
can be built by composing what exists** - most can. Only add a primitive when a demo genuinely
cannot be expressed.

Tiles are `apps/playground/src/tiles.tsx` + `apps/playground/src/styles.css`; update
`e2e/tests/playground.spec.ts` numbers if the planned count changes (numbers only).

## Group(s) for you:

- overlays-region / overlays-presence / overlays-line-comments / overlays-assignee
- collections-offline-sync / collections-sync-log / collections-rename / collections-hidden-passage /
  collections-book-search / collections-club-note

Read the reference tiles at /Users/milo/work/ui-sdk-repo/apps/docs/app/sink/tiles/{overlays,collections}.tsx
and build the ui-kit version of each with what exists: compound Dialog/Popover/Menu/TriggerMenu,
Avatar+presence dots, textarea/input for inline edit, scroll-area/scroll anchoring for stick-to-bottom,
combobox for searchable lists, tree for folders. Add a primitive only if one of them truly cannot be
expressed, and then keep it small (a pure helper in packages/core/src/foundation or engines, with
tests) - not a new subsystem.

Same rules as previous batches: real interaction, uses tags updated, planned entries removed, total
stays 115, CDP assertion per tile, screenshots light+dark under /tmp/sink-fill6/.