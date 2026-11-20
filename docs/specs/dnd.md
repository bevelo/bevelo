# @ui-kit/dnd — specification

Goal: drag and drop whose **decisions are pure functions**: what is being dragged,
what it collides with, where it lands, and what the new order is. The DOM layer
only measures and reports.

**Different from dnd-kit:** dnd-kit centres on React contexts and sensors that
call back into them, so its core decisions are hard to test outside a browser,
and sorting is entangled with DOM measurement. Here the drag is a **state
machine** (`idle → pending → dragging → settling`), collision and sorting are
**pure functions over rects**, and the keyboard sensor is a reducer producing the
same events as the pointer sensor — so a complete keyboard drag can be tested with
no DOM at all.

## Required modules

### `src/geometry.ts`
- `type Point = { x: number; y: number }`, `type Rect = { x, y, width, height }`
  (x/y are the top-left corner), `type Size`.
- `center(rect)`, `intersection(a, b)`, `intersectionArea(a, b)`,
  `distanceBetween(a, b)` (centres), `rectContains(rect, point)`,
  `clampPoint`, `expandRect(rect, by)`, `translateRect(rect, delta)`.
- All pure, all total (no exceptions).

### `src/collision.ts`
- `type CollisionInput = { active: { rect: Rect; id: string }; candidates: readonly { id: string; rect: Rect }[] }`
- `type Strategy = (input: CollisionInput) => { id: string; score: number } | undefined`
- Strategies: `closestCenter`, `closestCorners`, `rectIntersection`,
  `pointerWithin` (takes a point), `closestEdge` (returns the nearest edge of a
  rect with an inset — used by sortable to decide before/after).
- `composeStrategies(...strategies)`: first non-undefined wins.
- Every strategy documents its scoring in the code, and is deterministic for ties
  (breaks ties by the candidate's index in the input order).

### `src/sensors.ts`
- Pointer: `createPointerSensor({ activationDistance = 4, delayMs = 0 })`
  returning a reducer `(state, event) => { state, emit?: DragEvent[] }` handling
  `pointerdown|pointermove|pointerup|pointercancel`, with the activation
  threshold and optional long-press delay (both measured in the injected clock).
- Keyboard: `createKeyboardSensor({ step = 20, stepLarge = 40 })` reducer handling
  `keydown` with arrows/space/enter/escape, producing the same `DragEvent` union
  so a keyboard drag is the same machine run.
- `type DragEvent = { type: "start"; id } | { type: "move"; by } | { type: "drop" } | { type: "cancel" } | ...`

### `src/session.ts`
- `createDragSession({ sensor, collision, sortable? })`: the machine over
  `idle | pending | dragging | settling` with context
  `{ activeId, startedAt, delta, overId, order }`.
- `subscribe` for the DOM layer; `dispatch(event)` for sensors; `cancel()`.
- While `dragging`, each `move` recomputes `overId` through the collision strategy
  and, when `sortable` is present, the prospective order.

### `src/sortable.ts`
- `applySort(items: readonly { id: string; rect: Rect }[], activeId: string, overId: string): string[]`
  — pure permutation, stable, no allocation per item.
- `verticalSortingStrategy` / `horizontalSortingStrategy` / `rectSortingStrategy`
  (picked by `sortingStrategy(orientation)`) — dnd-kit's displacement
  arithmetic: rows between active and over shift by one active-item pitch
  plus the measured gap; the grid form moves each row to the rect arrayMove
  would give it, scale included. `DragItem.droppable === false` excludes an
  item from collision candidates; absent means droppable, so the active
  item's own slot competes as a candidate (dnd-kit's self-droppable).

### `src/autoscroll.ts`
- `computeAutoscroll({ pointer, viewport, threshold = 40, maxSpeed = 600, now, lastAt })`
  → `{ x, y } | undefined` — pure policy with acceleration, no timers inside.

### `src/dom.ts` (binding layer, jsdom-tested)
- `measureRects(elements)`, `observeRects(elements, cb)` (ResizeObserver +
  scroll, cleaned up), `draggedPreview(element, { transform })` (applies a
  transform, restores on dispose), `announceDrag(live, message)` — the DOM half,
  nothing else.

## Tests
geometry, collision (each strategy, ties, empty), sensors (threshold, delay,
keyboard sequence), session (full pointer drag, cancellation, sort while
dragging), sortable (permutation cases), autoscroll (edges, zero viewport).
At least 60 assertions across 6 files.
