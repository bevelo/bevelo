# Fill the next batch of planned sink tiles

115 tiles: 50 built, 65 planned. Replace the next batch with real demos where the kit's primitives
can express them. Same rules as last time: a real interaction, uses tags updated to the primitives
actually used, the planned entry removed, counts stay 115.

## Files
- apps/playground/src/tiles.tsx (edit)
- apps/playground/src/styles.css (only what the new demos need)

Candidates (read /Users/milo/work/ui-sdk-repo/apps/docs/app/sink/tiles/*.tsx for each; implement the
ones the kit can express, leave the rest planned and say why):
1. overlays-menubar / overlays-sidebar - a menubar with dropdowns and a collapsible sidebar layout
   (menubar, menu, collapsible, resizable).
2. overlays-file-tree - a tree with per-node actions (tree, menu, icon).
3. collections-lyrics / collections-chapter-prompt - a long scroll surface (scroll-area or
   virtual-list) with sticky headings and inline actions.
4. motion-timeline / motion-outline - a timeline of items where selecting one animates a
   detail panel (timeline, motion animate, resizable).
5. motion-theme / language-scheme - a theme picker that flips the page's data-theme from the tile
   (segmented-control, @ui-kit/styles tokens).
6. language-announce - a live region demo: typing announces through the platform announcer
   (input, @ui-kit/core announce).
7. reference-* - any remaining reference-family slot the kit can express.

## Acceptance
- pnpm --filter @ui-kit/playground typecheck && pnpm build twice.
- Counts update and the Planned chip filters correctly; CDP assertion per new tile.
- Screenshots light+dark under /tmp/sink-fill2/, with the list of ids moved to built.

Write ONLY the files listed. Report: tiles filled, still planned with reasons, assertions.