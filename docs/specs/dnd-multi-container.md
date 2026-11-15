# dnd.multi-container — dragging between containers

docs/LIBRARY-PARITY.md lists `dnd.multi-container` as absent: "the session is container-agnostic;
cross-list insertion policy and the board component are missing".

## Files
- packages/dnd/src/multi-container.ts (new)
- packages/dnd/test/multi-container.test.ts (new, >= 18 tests)

Read src/session.ts, src/sortable.ts (applySort, the insertion maths) and src/geometry.ts first.

## API
- interface Container { id: string; rect: Rect; items: readonly ItemRect[] } where ItemRect is
  { id: string; index: number; rect: Rect }.
- interface BoardState { containers: readonly Container[]; active: { id: string; containerId:
  string } | null; over: { containerId: string; index: number } | null }.
- `containerAt(containers, point): Container | undefined` — the innermost container under the
  point (smallest area wins when they overlap; documented).
- `insertionFor(container, point, axis): { index: number }` — the insertion index in that
  container, using the same midpoint rule as sortable's applySort so a single container behaves
  identically; an empty container gives index 0.
- `moveAcrossContainers(state, point): { from: { containerId, index }, to: { containerId,
  index } } | undefined` — resolves the container under the point, the insertion index in it,
  and reports nothing when the point is outside every container (so the drag keeps its last
  valid target).
- `applyBoardMove(state, move, itemId): readonly Container[]` — returns new containers with the
  item removed from its origin and inserted at the destination index; the origin container is
  left empty (not removed) and ids must stay stable.

## Tests
containerAt (single, nested/overlapping, outside), insertionFor (before/after midpoints, empty
container, axis), moveAcrossContainers (across, into an empty container, outside → undefined,
same container → reported as a move of index only), applyBoardMove (item moved, index adjusted
when moving down inside one container, item counts preserved, containers not mutated, ids
stable), and one end-to-end path: session with pointer sensor over two containers producing a
board move.

Write ONLY the files listed. Never edit package.json of another package, root configs, another
package's index.ts, capabilities.json, or another agent's files. No new dependencies (offline).
A hanging test is your bug. No console/process debug output in committed code.
Report: files, tests added, decisions, deviations, anything you could not do and why.