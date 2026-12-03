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

## Drop animations

`createDnd` snaps a drop into place unless you pass `settle`. `animateSettle()` from
`@bevelo/dnd/animate-settle` runs a timed FLIP on the Web Animations API (200 ms by default)
and adds about 0.5 kB. `springSettle()` from `@bevelo/dnd/flip` runs the same FLIP on a
spring from `@bevelo/motion` and adds about 2 kB. Measured with
`node scripts/check-size.mjs --verbose --only dnd/` (fully minified, gzip level 9): a list
is 14,296 B, a kanban with no settle 14,889 B, with `animateSettle` 15,380 B and with
`springSettle` 16,903 B.

## Stability

The pure layer (geometry, collision, spatial navigation, sensors, modifiers, sortable,
reorder, multi-container, transform) is `@stable` and follows semver. The drag session,
gestures, autoscroll, the DOM binding and the live controller are `@experimental` and may
change in any minor release.

## Docs

See the drag-and-drop and direct-manipulation pages in the
[Bevelo docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs/core/behaviors).
