// The registry of zones and items, and the DragLayout built from it. A measured zone's
// track comes from its items' layout rects in content coordinates, so scrolling changes
// only the zone's origin; a virtual zone reads track and origin from its TrackSource.

import { getTransformAgnosticClientRect, intersection, observeSize, scrollParents, trackFromRects } from "@bevelo/runtime";
import type { Axis, ItemTrack, Point, Rect, Scroller, TrackSource } from "@bevelo/runtime";
import type { DragLayout, Outline, TreeRules, Zone } from "../pure/state";

/** What a host registers for one drop zone. */
export type ZoneSpec = {
  readonly id: string;
  /** Main axis of the zone's items. Default "y". */
  readonly axis?: Axis;
  readonly disabled?: boolean;
  /**
   * Makes the zone a tree; `outline` from `@bevelo/dnd/tree` brings the tree maths. `expand`
   * hears the row the preview rests on (null when it leaves every row); `expandAfter` turns a
   * long enough rest into an expand.
   */
  readonly tree?: TreeRules & {
    readonly outline: Outline;
    readonly expand?: (key: string | null) => void;
  };
} & (
  | {
      /** The zone's order. A change after a drop is the signal that the app committed. */
      readonly items: readonly string[];
      readonly source?: never;
    }
  | {
      /** A virtualizer's rows: every key, mounted or not. */
      readonly source: TrackSource;
      readonly items?: never;
    }
);

export interface ZoneRecord {
  spec: ZoneSpec;
  el: HTMLElement | null;
  /** The measured track is stale. */
  dirty: boolean;
  track: ItemTrack | null;
  zone: Zone | null;
  /** What `zone` was built from; an equal list reuses it. */
  inputs: readonly unknown[];
  scrollers: readonly Scroller[] | null;
  stopSize: (() => void) | null;
}

export interface ItemRecord {
  readonly el: HTMLElement;
  readonly disabled: boolean;
}

let versions = 0;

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
  layout(previous: DragLayout | null): DragLayout;
  /** Observes the zone element's size; a resize marks the track stale. */
  attach(record: ZoneRecord, el: HTMLElement, onStale: () => void): () => void;
}

export function createRegistry(): Registry {
  const zones = new Set<ZoneRecord>();
  const items = new Map<string, ItemRecord>();

  function read(record: ZoneRecord): Zone | null {
    const { spec, el } = record;
    if (spec.disabled === true || el === null) return null;
    const axis = spec.axis ?? "y";
    const { source, tree } = spec;
    let origin: Point;
    let track: ItemTrack;
    if (source !== undefined) {
      origin = source.origin();
      track = source.track();
    } else {
      // The viewport position of the zone's content offset 0.
      const box = el.getBoundingClientRect();
      origin = { x: box.left + el.clientLeft - el.scrollLeft, y: box.top + el.clientTop - el.scrollTop };
      if (record.dirty || record.track === null) {
        const rectOf = (key: string): Rect | undefined => {
          const item = items.get(key)?.el;
          if (item === undefined || !item.isConnected) return undefined;
          const { x, y, width, height } = getTransformAgnosticClientRect(item);
          return { x: x - origin.x, y: y - origin.y, width, height };
        };
        record.track = trackFromRects(spec.items, rectOf, axis, (versions += 1));
        record.dirty = false;
      }
      track = record.track;
    }
    let clip: Rect | undefined = el.getBoundingClientRect();
    for (const scroller of scrollersOf(record)) clip = clip && intersection(clip, scroller.viewport());
    const { x, y, width, height } = clip ?? { ...origin, width: 0, height: 0 };
    const inputs = [spec.id, axis, track, origin.x, origin.y, x, y, width, height, tree?.indent, tree?.maxDepth, tree?.outline];
    if (record.zone !== null && inputs.every((input, i) => input === record.inputs[i])) return record.zone;
    record.inputs = inputs;
    const base = { id: spec.id, axis, frame: { x, y, width, height }, origin, track };
    return (record.zone =
      tree === undefined
        ? { kind: "list", ...base }
        : {
            kind: "tree",
            ...base,
            indent: tree.indent,
            outline: tree.outline,
            ...(tree.maxDepth === undefined ? {} : { maxDepth: tree.maxDepth }),
            depthOf: (key) => record.spec.tree?.depthOf(key) ?? 0,
            canNest: (parentId, ids) => record.spec.tree?.canNest?.(parentId, ids) ?? true,
          });
  }

  return {
    zones,
    items,
    zoneElements() {
      const out = new Map<string, HTMLElement>();
      for (const record of zones) if (record.el !== null) out.set(record.spec.id, record.el);
      return out;
    },
    layout(previous) {
      const next: Zone[] = [];
      for (const record of zones) {
        const zone = read(record);
        if (zone !== null) next.push(zone);
      }
      const same = previous !== null && previous.zones.length === next.length && next.every((zone, i) => previous.zones[i] === zone);
      return same ? previous : { zones: next };
    },
    attach(record, el, onStale) {
      record.el = el;
      record.dirty = true;
      record.scrollers = null;
      record.stopSize?.();
      record.stopSize = observeSize(el, () => {
        record.dirty = true;
        onStale();
      });
      return () => {
        if (record.el !== el) return;
        record.stopSize?.();
        record.stopSize = null;
        record.el = null;
        record.zone = null;
      };
    },
  };
}
