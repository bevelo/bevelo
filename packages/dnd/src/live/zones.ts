// The registry of zones and items, and the DragLayout built from it. A measured zone's
// track comes from its items' layout rects in content coordinates, so scrolling changes
// only the zone's origin; a virtual zone reads track and origin from its TrackSource.

import { getTransformAgnosticClientRect, intersection, observeSize, scrollerOf, scrollParents, trackFromRects } from "@bevelo/runtime";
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
   * calls `onExpand` after the preview rests on a row for `afterMs`.
   */
  readonly tree?: TreeRules & {
    readonly outline: Outline;
    readonly expand?: { readonly afterMs: number; onExpand(key: string): void };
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
  scrollers: readonly Scroller[] | null;
  stopSize: (() => void) | null;
}

export interface ItemRecord {
  readonly el: HTMLElement;
  readonly disabled: boolean;
}

const SCROLLABLE = /(auto|scroll|overlay)/;
let versions = 0;

/** The viewport position of the zone's content offset 0. */
function contentOrigin(el: HTMLElement): Point {
  const box = el.getBoundingClientRect();
  return { x: box.left + el.clientLeft - el.scrollLeft, y: box.top + el.clientTop - el.scrollTop };
}

/** The zone element's own scroller (when it scrolls) and every scrollable ancestor. */
export function scrollersOf(record: ZoneRecord): readonly Scroller[] {
  const { el } = record;
  if (el === null) return [];
  if (record.scrollers !== null) return record.scrollers;
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  const own = style !== undefined && SCROLLABLE.test(style.overflow + style.overflowX + style.overflowY);
  record.scrollers = own ? [scrollerOf(el), ...scrollParents(el)] : scrollParents(el);
  return record.scrollers;
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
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

  function contentRect(key: string, origin: Point): Rect | undefined {
    const el = items.get(key)?.el;
    if (el === undefined || !el.isConnected) return undefined;
    const box = getTransformAgnosticClientRect(el);
    return { x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height };
  }

  function read(record: ZoneRecord): Zone | null {
    const { spec, el } = record;
    if (spec.disabled === true || el === null) return null;
    const axis = spec.axis ?? "y";
    let origin: Point;
    let track: ItemTrack;
    if (spec.source !== undefined) {
      origin = spec.source.origin();
      track = spec.source.track();
    } else {
      origin = contentOrigin(el);
      if (record.dirty || record.track === null) {
        record.track = trackFromRects(spec.items, (key) => contentRect(key, origin), axis, (versions += 1));
        record.dirty = false;
      }
      track = record.track;
    }
    let frame: Rect | undefined = el.getBoundingClientRect();
    for (const scroller of scrollersOf(record)) frame = frame && intersection(frame, scroller.viewport());
    frame = frame === undefined ? { x: origin.x, y: origin.y, width: 0, height: 0 } : { x: frame.x, y: frame.y, width: frame.width, height: frame.height };
    const last = record.zone;
    const { tree } = spec;
    if (
      last !== null &&
      last.id === spec.id &&
      last.axis === axis &&
      last.track === track &&
      last.origin.x === origin.x &&
      last.origin.y === origin.y &&
      sameRect(last.frame, frame) &&
      (last.kind === "tree") === (tree !== undefined) &&
      (last.kind !== "tree" || (last.indent === tree?.indent && last.maxDepth === tree.maxDepth && last.outline === tree.outline))
    ) {
      return last;
    }
    const base = { id: spec.id, axis, frame, origin, track };
    record.zone =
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
          };
    return record.zone;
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
