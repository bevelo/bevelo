# virtual-list — specification

Read first: CONVENTIONS.md; packages/core/src/{signal,machine,render,component}.ts;
packages/core/src/components/{button,slider}.ts; and @ui-kit/virtual (src/index.ts + SPEC.md).

## What it is
A windowed list that renders only visible items and survives variable heights. It
consumes @ui-kit/virtual for the range maths and the scroll binding; it computes no
window itself.

## Files (only these)
- packages/core/src/components/virtual-list.ts
- packages/core/test/virtual-list.test.ts

Do NOT edit packages/core/src/index.ts, any other component, package.json, or any
other package.

## Contract
defineComponent / prop from ../component, Description from ../render.
Props: count (number, default 0), itemSize (number, default 32), overscan (number,
default 3), height (number, default 300), label (string).

Rendering: root is the scroll container (div, tabindex 0, role=list,
aria-rowcount=count, data-visible listing the visible range as "start-end"), an
inner spacer of the total height, and one child per visible index carrying
data-index and a fixed inline height so measurement is stable. The children are
placeholders a host fills (document that in the component's leading comment).

Binding: on mount create a virtualizer with createVirtualizer(root, { count,
itemSize, overscan, onRange }); on each range change write it to a signal and
re-render; dispose the virtualizer in the mount cleanup.

api: scrollToIndex(index, align), visibleRange().

## Tests (>= 12 tests)
Initial window covers the viewport with overscan and the spacer has the total
height; setting scrollTop and dispatching scroll updates data-visible and the
rendered indexes; a range that moves by one item keeps the nodes that are still
visible (assert node identity); count changes re-window; count 0 renders an empty
state; scrollToIndex moves the scroll container; aria attributes; dispose cleans up
(no scroll listener left: assert behaviour after dispose).