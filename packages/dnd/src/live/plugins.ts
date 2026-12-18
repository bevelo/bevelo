// The coordinator plugins that need the live side: autoscroll, virtual zones, tree zones and
// selection. The reducer-only plugins (`boardZones`, `operations`) live in `../pure/plugins`.

import { observeSize, startAutoscroll } from "@bevelo/runtime";
import type { Rect, TrackSource } from "@bevelo/runtime";
import type { AutoscrollPolicy, Axis } from "@bevelo/runtime/geometry";
import { carrySelection } from "../pure/plugins";
import type { DragLayout, Outline } from "../pure/state";
import type { DndPlugin } from "./dnd";
import { recordIn, scrollersOf } from "./zones";
import type { SourceShape, TreeSpec } from "./zones";

/**
 * Whether some zone's content ends past the viewport's far edge: a preview carried past the
 * end makes room of its own, and scrolling into that room would never stop.
 */
function contentPast(layout: DragLayout | undefined, viewport: Rect, axis: Axis): boolean {
  if (layout === undefined) return true;
  const end = axis === "y" ? viewport.y + viewport.height : viewport.x + viewport.width;
  return layout.zones.some((zone) => (axis === "y" ? zone.origin.y : zone.origin.x) + zone.track.total > end + 1);
}

/**
 * Edge autoscroll of the zone under the pointer, or the zone the drag started in, during a
 * pointer drag: the nearest scroller on each axis moves, faster closer to its edge. Keyboard
 * drags scroll their target into view without it.
 */
export function autoscroll(policy?: AutoscrollPolicy): DndPlugin {
  return {
    lift: (drag, pointer) =>
      pointer
        ? startAutoscroll({
            frame: drag.frame,
            ...(policy === undefined ? {} : { policy }),
            pointer: () => drag.state()?.pointer ?? null,
            scrollers: () => {
              const state = drag.state();
              const record = recordIn(drag.zones, state?.hit?.zoneId ?? state?.source.zoneId);
              return record === undefined ? [] : scrollersOf(record);
            },
            room: (scroller, axis, direction) => direction < 0 || contentPast(drag.state()?.layout, scroller.viewport(), axis),
            scrolled: (scroller, by) => drag.scrolled(scroller.target, by),
          })
        : undefined,
  };
}

/**
 * Re-measures a zone whenever its element resizes, through the shared size observer: content
 * that reflows mid-drag without a render (an image loading, a font swapping) moves the gaps
 * with it. Without it a zone re-measures at lift, on every render and on a window resize.
 */
export function observeZones(): DndPlugin {
  return { observe: (el, stale) => observeSize(el, stale) };
}

export interface VirtualZonesOptions {
  /** `carried` keeps every carried row mounted for compatibility; `primary` keeps only the interaction row mounted. */
  readonly retain?: "carried" | "primary";
}

/**
 * Zones over a virtualizer: a spec's `source` replaces `items`. Unmounted rows are targets,
 * the rows named by `retain` stay mounted for the drag, a keyboard step reveals its target row,
 * and the source's track version is the commit signal. At the end of a keyboard drag the primary
 * is revealed before retention is released, so focus restoration does not lose the row to the virtual window.
 */
export function virtualZones(options: VirtualZonesOptions = {}): DndPlugin<never, SourceShape> {
  return {
    measure: ({ source }) => source && { origin: source.origin(), track: source.track() },
    signal: ({ source }) => source?.track().version,
    reveal: ({ source }, index) => source && (() => source.reveal(index)),
    lift(drag, pointer) {
      const sourceState = drag.state()?.source;
      const primary = sourceState?.primary;
      const wanted = sourceState === undefined ? [] : options.retain === "primary" ? [sourceState.primary] : sourceState.carried;
      const retained: { readonly source: TrackSource; readonly release: () => void }[] = [];
      for (const {
        spec: { source },
      } of drag.zones) {
        if (source === undefined) continue;
        const keys = wanted.filter((key) => source.track().indexOf(key) >= 0);
        if (keys.length > 0) retained.push({ source, release: source.retain(keys) });
      }
      return () => {
        if (retained.length === 0) return;
        const releaseAll = (): void => {
          for (const { release } of retained) release();
        };
        if (pointer || primary === undefined) {
          releaseAll();
          return;
        }
        for (const { source } of retained) {
          const index = source.track().indexOf(primary);
          if (index >= 0) source.reveal(index);
        }
        let cancel = (): void => {};
        cancel = drag.frame.job({
          kind: "compute",
          beat: "commit",
          name: "virtual-zones-release",
          run: () => {
            cancel();
            releaseAll();
          },
        });
      };
    },
  };
}

/**
 * Tree zones: a spec's `tree` makes the zone an outline, with `outline` from
 * `@bevelo/dnd/tree` (or a host's own) doing the projection. A lift carries the row's visible
 * descendants, horizontal travel and the cross-axis arrows set the depth, and `tree.expand`
 * hears the non-carried row the preview rests on.
 */
export function treeZones(outline: Outline): DndPlugin<never, never, { readonly tree?: TreeSpec }> {
  return {
    build(base, spec) {
      const tree = spec().tree;
      return tree && outline.zone(base, () => spec().tree ?? tree);
    },
    change(drag, state) {
      const memo = drag.memo as { key?: string | null; expand?: ((key: string | null) => void) | undefined };
      const hitKey = state?.hit?.item?.key ?? null;
      const key = hitKey !== null && state?.source.carried.includes(hitKey) ? null : hitKey;
      if (key === memo.key) return;
      memo.expand?.(null);
      memo.key = key;
      memo.expand = recordIn(drag.zones, state?.hit?.zoneId)?.spec.tree?.expand;
      if (key !== null) memo.expand?.(key);
    },
  };
}

/**
 * Selection: `selected` is read at lift, and a primary key in it carries the whole set, in zone
 * then track order. A pressed key outside it lifts alone.
 */
export function selection(selected: () => Iterable<string>): DndPlugin {
  return { ids: selected, carry: carrySelection };
}
