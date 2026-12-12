// The registry of zones and items, and the DragLayout built from it. A measured zone's
// track comes from its items' layout rects in content coordinates, so scrolling changes
// only the zone's origin. A plugin may read the track another way (`virtualZones()`) or
// build another kind of zone over it (`treeZones()`).

import { intersection, scrollParents, trackFromRects } from "@bevelo/runtime";
import type { Axis, ItemTrack, Point, Rect, Scroller, TrackSource } from "@bevelo/runtime";
import type { DragLayout, EntityIdentity, TreeRules, Zone, ZoneBase } from "../pure/state";

/** What every zone spec has. */
export interface ZoneSpecBase {
  readonly id: string;
  /** Main axis of the zone's items. Default "y". */
  readonly axis?: Axis;
  readonly disabled?: boolean;
  /** Which point projects slots in this zone. Default "preview-center". */
  readonly hitPoint?: "preview-center" | "pointer";
  /** Pixels by which the hit frame extends past the zone element. Does not move the track. */
  readonly hitSlop?: Partial<Record<"top" | "right" | "bottom" | "left", number>>;
  /** Identity of this drop surface/container, when the host declares one. */
  readonly entity?: EntityIdentity;
}

/** A measured zone: the host renders `items` in order. */
export interface ItemsShape {
  /** The zone's order. A change after a drop is the signal that the app committed. */
  readonly items: readonly string[];
  readonly source?: never;
}

/** A zone over a virtualizer's rows, with `virtualZones()`. */
export interface SourceShape {
  /** A virtualizer's rows: every key, mounted or not. */
  readonly source: TrackSource;
  readonly items?: never;
}

/** A tree zone's rules and its hover hook, with `treeZones()`. */
export type TreeSpec = TreeRules & {
  /** Hears the non-carried row under the preview, or null; `expandAfter` turns a long rest into an expand. */
  readonly expand?: (key: string | null) => void;
};

/**
 * What a host registers for one drop zone: `items` in the core, and the shapes and fields its
 * plugins add. `Shape` is an alternative to `items`; `Extra` is added to every spec.
 */
export type ZoneSpec<Shape = never, Extra = never> = ZoneSpecBase &
  ([Extra] extends [never] ? unknown : Extra) &
  (ItemsShape | Shape);

/** A spec as the engine reads it, whatever its plugins. */
export type AnyZoneSpec = ZoneSpecBase & {
  readonly items?: readonly string[];
  readonly source?: TrackSource;
  readonly tree?: TreeSpec;
};

export interface ZoneRecord {
  spec: AnyZoneSpec;
  el: HTMLElement | null;
  /** The measured track is stale. */
  dirty: boolean;
  track: ItemTrack | null;
  zone: Zone | null;
  /** What `zone` was built from; an equal list reuses it. */
  inputs: readonly unknown[];
  scrollers: readonly Scroller[] | null;
  stopSize?: (() => void) | undefined;
}

export interface ItemRecord {
  readonly el: HTMLElement;
  readonly disabled: boolean;
  readonly entity?: EntityIdentity;
}

/** How a plugin reads a zone: its origin and track, and the zone it builds over the base. */
export interface ZoneReader {
  /** The origin and track of a zone the engine does not measure; undefined measures it. */
  readonly measure?: (spec: AnyZoneSpec) => { readonly origin: Point; readonly track: ItemTrack } | undefined;
  /** The zone over `base`; undefined makes it a list. `spec` reads the host's latest spec. */
  readonly build?: (base: ZoneBase, spec: () => AnyZoneSpec) => Zone | undefined;
  /** Watches an attached zone element; `stale` re-measures its track. Returns the unwatch. */
  readonly observe?: (el: HTMLElement, stale: () => void) => () => void;
}

let versions = 0;

/** The record of the zone with `id`. */
export function recordIn(zones: Iterable<ZoneRecord>, id: string | undefined): ZoneRecord | undefined {
  for (const record of zones) if (record.spec.id === id) return record;
  return undefined;
}

/** The zone element's own scroller (when it scrolls) and every scrollable ancestor. */
export function scrollersOf(record: ZoneRecord): readonly Scroller[] {
  const { el } = record;
  return el === null ? [] : (record.scrollers ??= scrollParents(el, true));
}

export interface Registry {
  readonly zones: Set<ZoneRecord>;
  readonly items: Map<string, ItemRecord>;
  /** Zone elements by id, for the writer. */
  zoneElements(): Map<string, HTMLElement>;
  /** Read pass: origins, frames and dirty tracks. Returns `previous` when nothing changed. */
  layout(previous: DragLayout | null, reader: ZoneReader): DragLayout;
  /** Attaches the zone element, watched by `reader.observe`, whose report marks the track stale. */
  attach(record: ZoneRecord, el: HTMLElement, onStale: () => void, reader: ZoneReader): () => void;
}

/** The registry; `layoutRect` measures an item's layout rect in the viewport. */
export function createRegistry(layoutRect: (el: Element) => Rect): Registry {
  const zones = new Set<ZoneRecord>();
  const items = new Map<string, ItemRecord>();

  function read(record: ZoneRecord, reader: ZoneReader): Zone | null {
    const { spec, el } = record;
    if (spec.disabled === true || el === null) return null;
    const axis = spec.axis ?? "y";
    const measured = reader.measure?.(spec);
    let origin: Point;
    let track: ItemTrack;
    if (measured !== undefined) {
      ({ origin, track } = measured);
    } else {
      // The viewport position of the zone's content offset 0.
      const box = el.getBoundingClientRect();
      const at = { x: box.left + el.clientLeft - el.scrollLeft, y: box.top + el.clientTop - el.scrollTop };
      if (record.dirty || record.track === null) {
        const rectOf = (key: string): Rect | undefined => {
          const item = items.get(key)?.el;
          if (item === undefined || !item.isConnected) return undefined;
          const { x, y, width, height } = layoutRect(item);
          return { x: x - at.x, y: y - at.y, width, height };
        };
        record.track = trackFromRects(spec.items ?? [], rectOf, axis, (versions += 1));
        record.dirty = false;
      }
      origin = at;
      track = record.track;
    }
    const box = el.getBoundingClientRect();
    const slop = spec.hitSlop;
    let clip: Rect | undefined = box;
    if (slop !== undefined) {
      clip = {
        x: box.x - (slop.left ?? 0),
        y: box.y - (slop.top ?? 0),
        width: box.width + (slop.left ?? 0) + (slop.right ?? 0),
        height: box.height + (slop.top ?? 0) + (slop.bottom ?? 0),
      };
    }
    for (const scroller of scrollersOf(record)) clip = clip && intersection(clip, scroller.viewport());
    const { x, y, width, height } = clip ?? { ...origin, width: 0, height: 0 };
    const inputs = [spec.id, axis, track, origin.x, origin.y, x, y, width, height, spec.hitPoint, spec.entity?.type, spec.entity?.scope];
    if (record.zone !== null && inputs.every((input, i) => input === record.inputs[i])) return record.zone;
    record.inputs = inputs;
    const base = {
      id: spec.id,
      axis,
      frame: { x, y, width, height },
      origin,
      track,
      ...(spec.hitPoint === undefined ? {} : { hitPoint: spec.hitPoint }),
      ...(spec.entity === undefined ? {} : { entity: spec.entity }),
    };
    return (record.zone = reader.build?.(base, () => record.spec) ?? { kind: "list", ...base });
  }

  return {
    zones,
    items,
    zoneElements() {
      const out = new Map<string, HTMLElement>();
      for (const record of zones) if (record.el !== null) out.set(record.spec.id, record.el);
      return out;
    },
    layout(previous, reader) {
      const next: Zone[] = [];
      for (const record of zones) {
        const zone = read(record, reader);
        if (zone !== null) next.push(zone);
      }
      const same = previous !== null && previous.zones.length === next.length && next.every((zone, i) => previous.zones[i] === zone);
      return same ? previous : { zones: next };
    },
    attach(record, el, onStale, reader) {
      record.el = el;
      record.dirty = true;
      record.scrollers = null;
      record.stopSize?.();
      record.stopSize = reader.observe?.(el, () => {
        record.dirty = true;
        onStale();
      });
      return () => {
        if (record.el !== el) return;
        record.stopSize?.();
        record.stopSize = undefined;
        record.el = null;
        record.zone = null;
      };
    },
  };
}
