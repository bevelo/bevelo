# @bevelo/virtual

Windowing for long lists and grids. Given a scroll offset, a viewport size and the item
sizes, it answers which items to render and where they sit. Variable and measured
heights, lanes, sticky indices, two-axis grids, header bands and scroll anchoring are
covered. The maths is pure and lives in `@bevelo/virtual/core`; `createVirtualizer` binds
it to a runtime scroller, an element or the window.

## Install

```sh
pnpm add @bevelo/virtual
```

## Usage

```ts
import { createVirtualizer } from "@bevelo/virtual";

const list = createVirtualizer({
  scroller: () => scrollEl,
  count: messages.length,
  key: (i) => messages[i].id, // sizes and the scroll anchor follow keys
  estimate: 96,
  anchor: "end", // start at the end, follow appends while at the end
});

list.subscribe(() => render(list.get().items)); // each item: key, index, start, size
// Give each rendered item data-key={item.key} and ref={list.measure}.
```

The pure maths stands alone:

```ts
import { computeRange, createSizeIndex, toRangeIndex } from "@bevelo/virtual/core";

const sizes = createSizeIndex({ count: 10_000, estimate: () => 32 });
const range = computeRange({ count: 10_000, scroll: 4_000, viewport: 600, estimate: () => 32, index: toRangeIndex(sizes) });
```

## Stability

The range, measure, extractor, grid and header maths are `@stable` and follow semver. Key
anchors, `alignedOffset`, `trackOf`, `createVirtualizer` and `observeViewport` are
`@experimental` and may change in a minor release.

## Docs

See the lists and trees behavior pages in the
[Bevelo docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs/core/behaviors).
