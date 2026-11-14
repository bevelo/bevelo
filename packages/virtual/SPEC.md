# @ui-kit/virtual — specification

Goal: windowing that stays correct when item sizes are unknown, when the list grows
in both directions, and when the browser restores a scroll offset.

**Different from the usual react-virtual-style hook:** virtualisers normally assume
a measured sizes map and window over it, which makes the first frame wrong and a
prepend jump the viewport. Here the **range math is pure and separate** (`range.ts`),
sizes are a **prefix-sum index with binary search** (so variable heights cost
O(log n) per lookup, not a scan), unknown sizes use an estimate with **scroll
anchoring** so growth above the viewport does not move what the user is reading, and
the DOM layer is a thin observer.

## Required modules

### `src/range.ts`
- `type RangeInput = { count: number; scroll: number; viewport: number; overscan?: number; estimate: (index: number) => number; measured?: (index: number) => number | undefined }`
- `computeRange(input): { start: number; end: number /* exclusive */; offset: number; size: number; total: number }`
  where `offset` is the translate to apply to the first rendered item and `size` is
  the rendered window's size.
- Handles `count === 0`, viewport 0, scroll beyond the end, and non-uniform sizes;
  clamps `start`/`end` to `[0, count]`.
- Must be O(log n) in the number of items for lookups (build a prefix sum when
  measured sizes exist), not O(n) per call.

### `src/measure.ts`
- `createSizeIndex({ count, estimate })` returning
  `{ set(index, size), sizeOf(index), total(), clear(), hasMeasured(index) }`.
- Prefix sums with binary search for "which item is at offset X".
- `sizeOf` returns the measured size when present, else the estimate.
- `set` invalidates only the suffix it must; document the complexity.

### `src/anchor.ts`
- `anchorFor({ index, offsetWithinItem })` and
  `reconcileAnchor(anchor, index: SizeIndex, scrollAfter: number): number` — given
  the item under the viewport's top edge before a measurement or a prepend, returns
  the scroll offset that keeps it in the same visual place.
- Pure; the DOM layer applies the result.

### `src/bidirectional.ts`
- `createWindow({ initialStart, initialEnd })`: for chat/log lists that grow in both
  directions — `prepend(n)`, `append(n)`, `total()`, and the scroll correction that
  keeps the visible items still.

### `src/dom.ts` (binding layer, jsdom-tested)
- `createVirtualizer(element, { itemSize, overscan, onRange, scheduler })`: listens to
  `scroll` and `ResizeObserver`, computes the range through `range.ts`, and calls
  `onRange(range)` only when it changed. Returns
  `{ scrollToIndex(index, align), update(), destroy() }` with rAF-batched scroll
  handling through an injected scheduler (same `Scheduler` shape as @ui-kit/motion).

## Tests
range (empty, single, variable, overscan, clamped), measure (binary search vs a
brute-force prefix scan on random data), anchor (prepend keeps the viewport,
measurement above the fold), bidirectional, dom (scroll → one callback, resize,
destroy). At least 45 assertions across 5 files.
