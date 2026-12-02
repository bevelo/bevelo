# @bevelo/virtual

Windowing for long lists and grids. Given a scroll offset, a viewport size and the item
sizes, it answers which items to render and where they sit. Variable and measured
heights, lanes, sticky indices, two-axis grids, header bands and scroll anchoring are
covered. The maths is pure; `createVirtualizer` binds it to a scrolling element.

## Install

```sh
pnpm add @bevelo/virtual
```

## Usage

```ts
import { computeRange, createSizeIndex, toRangeIndex } from "@bevelo/virtual";

const sizes = createSizeIndex({ count: 10_000, estimate: () => 32 });

const range = computeRange({
  count: 10_000,
  scroll: 4_000,
  viewport: 600,
  estimate: () => 32,
  index: toRangeIndex(sizes),
});

// Render items range.start .. range.end - 1, offset by range.offset,
// inside a spacer that is range.total pixels tall.
```

When a row reports its real size, write it into the index with `sizes.set(index, px)`
and compute again. The window stays O(log n) per frame.

## Stability

The range, measure, anchor, grid and header maths and `createVirtualizer` are `@stable`
and follow semver. `observeViewport` is `@experimental` and may change in a minor release.

## Docs

See the lists and trees behavior pages in the
[Bevelo docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs/core/behaviors).
