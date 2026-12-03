# @bevelo/dnd

Drag and drop as data. `dragReducer` advances one drag from lift to drop, pointer and
keyboard alike, and derives the target, the shifts and the drop result from the state. The
apply helpers turn a drop result into new app data by key. `createDnd` is the one DOM
coordinator: zones, items, the preview and the live region. One list zone with pointer and
keyboard moves is the core; several zones, trees, virtual zones, selection, copy, swap and
link, autoscroll and resize observation are plugins passed in `plugins`, so an app ships
only the ones it imports.

## Install

```sh
pnpm add @bevelo/dnd
```

## Usage

```ts
import { createDnd } from "@bevelo/dnd/dom";
import { applyListDrop } from "@bevelo/dnd/apply";

const dnd = createDnd({
  onDrop: (result) => render(applyListDrop(items, result, { key: (item) => item.id })),
});
dnd.zone({ id: "list", items: items.map((item) => item.id) }).attach(listElement);
for (const row of rows) dnd.item(row.dataset.id, row);
```

## Drop animations

`createDnd` snaps a drop into place unless you pass `settle`. `animateSettle()` from
`@bevelo/dnd/animate-settle` runs a timed FLIP on the Web Animations API (200 ms by default)
and adds about 0.5 kB. `springSettle()` from `@bevelo/dnd/flip` runs the same FLIP on a
spring from `@bevelo/motion` and adds about 2 kB. Measured with
`node scripts/check-size.mjs --verbose --only dnd/` (fully minified, gzip level 9): a list
is 11,901 B, a kanban (`boardZones`, `operations`, `autoscroll`) with no settle 13,717 B,
with `animateSettle` 14,233 B and with `springSettle` 15,753 B.

## Stability

Spatial navigation, sensors, reorder and transform are `@stable` and follow semver. The drag
state, tree projection, apply helpers, announcements, gestures, measurement and the
coordinator are `@experimental` and may change in any minor release.

## Docs

See the drag-and-drop and direct-manipulation pages in the
[Bevelo docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs/core/behaviors).
