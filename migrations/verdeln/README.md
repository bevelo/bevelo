# Verdeln dnd-kit → @ui-kit/dnd migration: hand edits

These are the **hand edits** the codemod cannot make, as reviewable unified diffs. They
were produced by editing a copy of Verdeln and diffing it against the pristine copy:

    baseline  /tmp/verdeln-orig   (pristine verdeln packages/ + apps/)
    edited    /tmp/verdeln-mig    (same tree, codemod already applied + these edits)
    typecheck /tmp/verdeln-mig/tsconfig.mig.json  (paths → /Users/milo/work/ui-next/packages/*/src)

Each patch contains both kinds of change for its file: the codemod's import rewiring and
the hand edit, because a reviewer should see the file's whole move away from dnd-kit. A
patch therefore applies to the **pristine** tree (verified: every hunk applies clean) and
the result is byte-identical to `/tmp/verdeln-mig`.

## Typecheck result

| tree | errors |
|------|--------|
| before (pristine + codemod, no hand edits) | **212** total — 206 in verdeln, 6 inside ui-next's own `packages/core` (unrelated to this migration) |
| after (this patch set) | **151** total — 145 in verdeln, 6 in ui-next |
| the 11 files these patches touch | **63 → 0** |

`npx tsc` is blocked by the repo's `devEngines` pin on npm; the same compiler was run as
`./node_modules/.bin/tsc -p tsconfig.mig.json` from `/tmp/verdeln-mig`.

## Order

Apply in numeric order. 01–02 are the engine-facing modules the rest consume; 03–05 are the
kanban family; 06–09 are consumers; 10–11 are the document-session seam (10 changes an API
that 11 consumes).

    00-tsconfig.mig.json.patch      inspection harness only (adds 2 files to `include`)
    01-collision.ts.patch           the strategy module
    02-sensors.ts.patch             activation options, pointer sensor deleted
    03-kanbanDragProtocol.ts.patch  Over shape (ripple for 04/05)
    04-useKanbanDndKernel.ts.patch  monitor + data bag
    05-kanban.tsx.patch             DndContext/DragOverlay/measuring/SortableContext
    06-boardCardSessionDragOverlayContext.tsx.patch
    07-CollectionStatusGroupsEditor.tsx.patch
    08-TasksBoardView.tsx.patch
    09-CollectionMultiTagSelect.tsx.patch
    10-useRuntimeDocumentSessionDnd.ts.patch
    11-RuntimeDocumentInteractionShell.tsx.patch   (one line: activation)

## Apply / revert (one command each)

    # apply
    cd /tmp && rm -rf verdeln-work && cp -R verdeln-orig verdeln-work && \
      for p in /Users/milo/work/ui-next/migrations/verdeln/*.patch; do patch -p1 -d verdeln-work < "$p"; done

    # revert (from the patched tree, reverse order)
    cd /tmp && for p in $(ls -r /Users/milo/work/ui-next/migrations/verdeln/*.patch); do patch -R -p1 -d verdeln-work < "$p"; done

`apply.sh` / `revert.sh` in this directory do exactly that. The apply target is the
**pristine** tree; applying to an already-codemodded tree fails by design (the hunks are
already there).

---

## Per patch

### 00 — tsconfig.mig.json (harness)
Rationale: `boardCardSessionDragOverlayContext.tsx` and `kanbanDragProtocol.ts` were not in
the 40-file `include`, so their migration was invisible to the typecheck. Both are added
(42 files). This is the inspection harness, not part of the host payload; its `@/*` paths
are absolute, so point them at your working copy before typechecking a tree other than
`/tmp/verdeln-mig`.

### 01 — `packages/drag-core/src/collision.ts` (38 → 0 errors)
Rationale: dnd-kit's `CollisionDetection` returned a *ranked array* and read
`droppableContainers[].data.current` to ask each candidate what kind it was. A `Strategy` gets
ids and rects and answers one id, so the five detectors collapse into one: the smallest
candidate containing the dragged item's centre (`pointerWithin`), else `closestCenter` — the
kind precedence *is* the nesting order of the DOM those targets live in. The status editors
get `verdelnFlatListCollisionDetection` (containing target, else `closestCorners`).

What the host loses (all of it real):
* **per-kind candidate filters.** "Only cards are candidates while a card drags", "only
  peer column-sort droppables while a column sorts", "skip the source block's own droppable"
  cannot be expressed: a strategy never sees `data`. A drop still cannot go wrong — the
  kanban kernel and the session classify `over.data` and return "no target" — but a foreign
  id can now be `over`, and a column drag over a card resolves to that card's lane. The
  engine's way to filter is **registration**: do not register (`disabled: {droppable: true}`)
  the droppables a drag must not land on.
* **the sticky-winner hysteresis.** It existed to stop dnd-kit re-rendering every droppable
  subscriber when `over` changed. There is no such subscription here (one id per move, an
  "over" event only when it changes), so keeping it would hide real target changes.
* `resetVerdelnStickyCollisionWinner` is deleted with it; the session hook's call to it is
  removed in 10.
* `boardCardCrossSurfaceCollisionDetection`, `blockCrossSurfaceCollisionDetection`,
  `boardColumnSortCollisionDetection` are deleted (no Strategy can branch on kind).
* **the pointer is gone.** dnd-kit compared the *pointer* against droppable rects; a strategy
  sees the active rect, so "under the pointer" becomes "under the dragged item's centre".
  The offset is bounded by where the press landed inside the item and is the same centre the
  plan and `applySort` already use.
Tests: `packages/drag-core/src/collision.test.ts` (imports `ClientRect`/`CollisionDetection`
from @dnd-kit/core; asserts all five detectors and the sticky winner) tests a design that no
longer exists — it must be **replaced** by strategy tests over `CollisionInput`, not updated.
No test covers the new module yet.

### 02 — `packages/drag-core/src/sensors.ts` (3 → 0 errors)
Rationale: the engine has one pointer pipeline per document, so activation is
DndContext's `activation` prop, not a sensor class. The module becomes
`verdelnActivation({activationDelay|activationDistance|activationTolerance}) → {distance} |
{delayMs, tolerance}` plus `VERDELN_ACTIVATION`, and `createVerdelnSensors()` returns only the
engine's keyboard token so the 18 existing `sensors={createVerdelnSensors(...)}` call sites
keep working.

What the host loses:
* **`canStartDragFromTarget` cannot be expressed at all.** Activation says *when*, never
  *where*. The gate must move to the row: `setActivatorNodeRef` on a handle, or
  `stopPropagation` on the control. The option is still accepted, does nothing, and warns
  once in development; call sites that pass it and must move their gate:
  `collection-view/views/shell/CollectionViewScopedRowList.tsx`,
  `collection-view/hooks/useCollectionColumnDrag.ts`, and the document session (10).
* `VerdelnPointerSensor` is deleted (a class sensor is refused by the compat layer).
* the 5px threshold is no longer attached to the sensor: a surface that wants it must pass
  `activation={verdelnActivation()}`, otherwise the tracker's 2px default applies. Every
  remaining `sensors={createVerdelnSensors(...)}` call site is a place to add `activation`.
Tests: `packages/drag-core/src/sensors.test.ts` (imports `KeyboardSensor` from @dnd-kit/core,
asserts the target gate) must be rewritten against `verdelnActivation`; the target-gate case
has **no replacement** — the capability is gone.

### 03 — `packages/drag-core/src/kanban/kanbanDragProtocol.ts` (ripple)
Rationale: `kanbanOverTargetFromOver` read `over.data.current`; the engine publishes the
registered value itself. Type and reader take `Over` from `@ui-kit/react/compat` and read
`over.data`. Required for 04/05 to compile against the compat event shape.
What the host loses: nothing beyond the wrapper — but any *other* reader of
`.data.current` on a compat event now reads `undefined` (the compile error is the point).

### 04 — `packages/drag-core/src/kanban/useKanbanDndKernel.ts` (4 → 0 errors)
Rationale: `useDndMonitor` comes from `@ui-kit/react/compat` (same stream as the provider's
own callbacks) and the kernel reads `event.active.data` / `over.data`. The state machine
itself is unchanged.
What the host loses: dnd-kit's `event.collisions` and `activatorEvent` (the kernel never read
them); `active.data` is the registered value, not `{current}`.
Tests: `useKanbanDndKernel.test.tsx` / `kanbanModel.test.ts` feed mock dnd-kit events with
`data.current` and must feed `{id, data}`.

### 05 — `packages/ui/src/components/kanban/kanban.tsx` (6 → 0 errors)
Rationale: the owned board is a compat `DndContext` with `activation={VERDELN_ACTIVATION}`
and the one session strategy; `measuring={OWNED_MEASURING}` is dropped (the engine measures
every registered node per frame — the prop is accepted-and-ignored, keeping it would keep a
`@dnd-kit/core` import and a dead constant); `KanbanBoard`'s `strategy` prop is dropped
(SortableContext is a passthrough and a dnd-kit sorting strategy never had a seam);
`KanbanOverlay` no longer wraps the compat `DragOverlay` in its own portal (the overlay is
already a body portal).
What the host loses: `KanbanBoard`'s `strategy` prop (was `rectSortingStrategy` — a no-op
token); dnd-kit's overlay clone/measure (the compat overlay places the children at rect +
delta, and `dropAnimation={null}` is the only accepted value, so **there is no drop
animation**); the board re-renders once per drag event through the monitor (unchanged).
Tests: `packages/ui/src/components/kanban/kanban.test.tsx` renders `<Kanban dndContext="owned">`
but asserts neither `measuring` nor the portal, so it needs no edit — worth re-running.

### 06 — `boardCardSessionDragOverlayContext.tsx` (newly included; 0 → 0)
Rationale: monitor from the compat layer, `readCollectionBoardDragSource(event.active.data)`.
What the host loses: `event.active.data.current` (now `.data`); the monitor still must live
outside the overlay because the overlay's children only mount while a drag is active.

### 07 — `CollectionStatusGroupsEditor.tsx` (5 → 0 errors)
Rationale: its own detector becomes `verdelnFlatListCollisionDetection` (containing target so
a 1–2px separator can receive `over`, else `closestCorners`); `measuring` is dropped;
`useSensors(useSensor(PointerSensor, {activationConstraint: {distance: 6}}))` becomes
`activation={verdelnActivation({activationDistance: 6})}`; `CSS.Transform.toString` becomes
`transformCss` from `@ui-kit/dnd`.
What the host loses: the pointer sensor class (activation is the provider's), dnd-kit's
measuring strategy (engine measures per frame), and exact pointer containment (the centre of
the dragged row stands in for the pointer — for full-width rows that is the same row).
Tests: no test covers this editor's collision or reordering.

### 08 — `TasksBoardView.tsx` (1 → 0 errors)
Rationale: `over.rect` does not exist on the compat event, so each column registers a live
rect reader from its own `useDroppable()` and the drop menu is anchored from that
(`x/y` instead of `left/top`); `CSS.Translate.toString` → `transformCss`; sensors →
`activation` + keyboard token.
What the host loses: the rect arrives from the engine's rect cache (invalidated on scroll and
resize) instead of dnd-kit's droppable measurement — same box, one owner; and the menu's
anchor is read at drop time rather than carried on the event.
Tests: no test covers the drop-choice menu position.

### 09 — `CollectionMultiTagSelect.tsx` (0 → 0)
Rationale: the `measuring={{droppable: {strategy: MeasuringStrategy.Always}}}` prop and its
`@dnd-kit/core` import are deleted; nothing else changes (its collision comes from
`collectionStatusGroupSort.ts`, whose own patch is separate).
What the host loses: the measuring hint (engine measures per frame) — no observable change.

### 10 — `useRuntimeDocumentSessionDnd.ts` (1 → 0 errors; also removes the 5 in 11)
Rationale: the session's engine-facing surface is rewritten — `collisionDetection` is the
engine `Strategy`, `sensors` is the keyboard token plus `activation`, the sticky reset is
gone — and the three dnd-kit facts the *legacy* readers need are now **measured, not
invented**: the press point comes from a capture-phase `pointerdown` listener, the active
rect and the over rect are read from the elements the ids name (`data-block-id`,
`data-collection-view-row-id`, `data-collection-board-column-drop`).
What the host loses:
* `activatorEvent` has no counterpart — the engine's tracker owns the press and never
  publishes it. The host keeps its own listener, in the capture phase so `stopPropagation`
  on a handle cannot hide the press.
* `active.rect.current.initial` / `over.rect` have no counterpart on the event; the ghost's
  slot height and the before/after resolution now come from `getBoundingClientRect` at event
  time. A target whose id maps to no element yields "no measurement" (fallbacks: 40px, no
  increment) instead of dnd-kit's measured box.
* **the target-gated activation** (block handle, kanban column handle, board row) is gone:
  the engine cannot refuse a press by target. Those handles must carry
  `setActivatorNodeRef` before this file's predicate can be deleted.
* `legacyDndKitEvent`/`legacyOver` are a **seam, not a destination**: react-editor's
  `chrome/blockDrag.tsx` (own `startX/startY/pointerId` bookkeeping, ghost placement) and
  collection-view's `views/board/boardColumnPointerInsert.ts` still read dnd-kit fields.
  The design change that removes them is to drop that controller's pointer bookkeeping and
  drive the engine's overlay/plan/multi-container instead — done here only at the boundary.
Tests: no test covers the cross-surface session; `RuntimeDocumentBlockHandleLayer.test.tsx`
stubs `useDraggable` and is unaffected.

### 11 — `RuntimeDocumentInteractionShell.tsx` (one line)
Rationale: consumes 10's new `activation` so the document session keeps its 5px threshold
(the engine's default is 2px). Its five handler-type errors disappear because 10 retyped the
handlers to the compat event.
What the host loses: nothing; this is where the 5px would silently become 2px if the line
were forgetten.

---

## Where a design change beats a patch (reported, not patched here)

1. **drag-core's collision is deleted, not ported** (01). A Strategy cannot see candidate
   kinds or the pointer; porting the five detectors would mean smuggling dnd-kit's args
   through a cast. If per-drag candidate filtering is ever needed, it belongs in
   registration (`disabled:{droppable:true}`), not in collision.
2. **`VerdelnPointerSensor` is deleted, not subclassed** (02). The engine refuses class
   sensors and has no target gate; a subclass can only be a lie.
3. **react-editor's block drag controller (`chrome/blockDrag.tsx`) should lose its
   `activatorEvent`-derived pointer state entirely.** It keeps `startX/startY/pointerId` and
   places its own ghost, all of which the engine's tracker, overlay and plan already own.
   Until it does, 10 must carry the legacy adapter.
4. **`packages/drag-core/src/overlay.tsx` defaults `dropAnimation` to a non-null object**,
   which compat's `DragOverlay` refuses at runtime (GAPS.20) — every `<VerdelnDragOverlay>`
   without `dropAnimation={null}` throws. Outside the nine; must be `null`.
5. **A board-column drag's peer filter** (only same-kanban column-sort droppables) is the
   clearest thing the engine cannot express and that is *not* worth a Strategy hack: express
   it by not registering the card droppables while a column drag runs.
