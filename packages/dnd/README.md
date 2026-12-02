# @bevelo/dnd

Drag and drop as plain values. Sensors are reducers over device events, collision
strategies pick a drop target from rects, and the sortable maths says how far every row
shifts while a drag is in flight. None of that touches the DOM, so a whole gesture can be
replayed in a test. `createDragController` and `createDragSpace` are the live layer that
binds it to elements.

## Install

```sh
pnpm add @bevelo/dnd
```

## Usage

```ts
import { arrayMove, closestCenter, transformCss } from "@bevelo/dnd";

const over = closestCenter({
  active: { id: "b", rect: { x: 0, y: 140, width: 200, height: 40 } },
  candidates: [
    { id: "a", rect: { x: 0, y: 0, width: 200, height: 40 } },
    { id: "c", rect: { x: 0, y: 100, width: 200, height: 40 } },
  ],
});
// over?.id === "c"

const order = arrayMove(["a", "b", "c"], 1, 2); // ["a", "c", "b"]
const css = transformCss({ x: 0, y: -40 });     // "translate3d(0px, -40px, 0)"
```

## Stability

The pure layer (geometry, collision, spatial navigation, sensors, modifiers, sortable,
reorder, multi-container, transform) is `@stable` and follows semver. The drag session,
gestures, autoscroll, the DOM binding and the live controller are `@experimental` and may
change in any minor release.

## Docs

See the drag-and-drop and direct-manipulation pages in the
[Bevelo docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs/core/behaviors).
