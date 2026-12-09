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

## Lifecycle monitors

Several consumers can observe the same drag without sharing callbacks. `monitorDrag`
projects the coordinator's state store into `start`, `update`, `end` and `settled` events.
The `end` state carries the final input, collision, operation, target, result and outcome:
a drop with no valid result is distinct from a cancel, and a cancel names its reason.

```ts
import { monitorDrag } from "@bevelo/dnd/monitor";

const stop = monitorDrag(dnd.state, (event) => {
  if (event.type === "end" && event.state.outcome.type === "cancel") {
    console.log(event.state.outcome.reason);
  }
});
```

A monitor hears only transitions after it subscribes. Read `dnd.state.get()` as well when
attaching while a drag may already be active. The monitor is a separate subpath; adding it
to the measured list fixture costs 153 B gzip.

## Board target resolution

`boardZones()` resolves overlapping zones to the smallest containing frame, so a nested
card or lane target wins over the surface behind it. The previous zone remains sticky
through the hysteresis region, but a strictly smaller containing zone wins immediately.
`boardZones({ overlap: "registration" })` restores registration-order overlap resolution,
`outside: "nearest"` targets the nearest frame outside every zone, and `sticky: false`
disables stickiness.

`collision` adds product-specific priority. It receives the zones, point, previous hit and
drag source, and answers the zone before stickiness is applied:

```ts
import { rectContains } from "@bevelo/runtime";

boardZones({
  collision: (zones, point, _previous, source) => {
    const inside = zones.filter((zone) => rectContains(zone.frame, point));
    const cards = inside.filter((zone) => zone.id.startsWith("card:"));
    return source?.primary.startsWith("card-") ? (cards[0] ?? inside[0]) : inside[0];
  },
});
```

Containment and product priority are the host's policies, not hard-coded zone types. Set
`sticky: false` when the custom collision must fully own the answer.

## Drop animations

`createDnd` snaps a drop into place unless you pass `settle`. `animateSettle()` from
`@bevelo/dnd/animate-settle` runs a timed FLIP on the Web Animations API (200 ms by default)
and adds about 0.5 kB. `springSettle()` from `@bevelo/dnd/flip` runs the same FLIP on a
spring from `@bevelo/motion` and adds about 2 kB. Measured with
`node scripts/check-size.mjs --verbose --only dnd/` (fully minified, gzip level 9): a list
is 12,275 B, a kanban (`boardZones`, `operations`, `autoscroll`) with no settle 14,490 B,
with `animateSettle` 15,039 B and with `springSettle` 16,653 B.

## Stability

Spatial navigation, sensors, reorder and transform are `@stable` and follow semver. The drag
state, tree projection, apply helpers, announcements, gestures, measurement and the
coordinator are `@experimental` and may change in any minor release.

## Docs

See the drag-and-drop and direct-manipulation pages in the
[Bevelo docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs/core/behaviors).
