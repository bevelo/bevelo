// Hierarchical 4-level spatial hash pyramid CanvasDocument in memory with coarse tile directory.
// @experimental — may change in any minor release.

import { notifyListeners } from "@bevelo/runtime/store";
import type { Rect } from "./surface";
import { rectsIntersect } from "./geometry";
import { isGeometryField, withField } from "./fields";
import { compareOrder } from "./order";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";

const LEVEL_SIZES = [256, 1024, 4096, 16384] as const;
const COARSE_SIZE = 4096;
const COARSE_BUILD_THRESHOLD = 1024;
const MAX_FINE_QUERY_CELLS = 256;
const MAX_COARSE_QUERY_TILES = 256;
const MAX_STAMP = 0x7fffffff;
const MAX_GRID_COORD = 1e12;
const SMI_BIAS = 0x4000;
const PACK_BIAS = 0x2000000;
const PACK_STRIDE = 0x4000000;

type CellKey = number | string;

interface Entry<T extends CanvasElement> {
  el: T;
  stamp: number;
  level: number;
  cells: CellKey | CellKey[] | undefined;
  coarseCells: CellKey | CellKey[] | undefined;
}

function levelFor(width: number, height: number): number {
  const span = width > height ? width : height;
  if (span <= 256) return 0;
  if (span <= 1024) return 1;
  if (span <= 4096) return 2;
  if (span <= 16384) return 3;
  return -1;
}

function cellKey(cx: number, cy: number): CellKey {
  if (cx >= -SMI_BIAS && cx < SMI_BIAS && cy >= -SMI_BIAS && cy < SMI_BIAS) {
    return ((cx + SMI_BIAS) << 15) | (cy + SMI_BIAS);
  }
  if (cx >= -PACK_BIAS && cx < PACK_BIAS && cy >= -PACK_BIAS && cy < PACK_BIAS) {
    return -((cx + PACK_BIAS) * PACK_STRIDE + (cy + PACK_BIAS) + 1);
  }
  return `${cx}:${cy}`;
}

function finiteSpan(x: number, y: number, w: number, h: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0;
}

function gridRange(rect: Rect, size: number): readonly [number, number, number, number] | undefined {
  const minX = Math.floor(rect.x / size);
  const maxX = Math.floor((rect.x + rect.width) / size);
  const minY = Math.floor(rect.y / size);
  const maxY = Math.floor((rect.y + rect.height) / size);
  return Math.abs(minX) <= MAX_GRID_COORD &&
    Math.abs(maxX) <= MAX_GRID_COORD &&
    Math.abs(minY) <= MAX_GRID_COORD &&
    Math.abs(maxY) <= MAX_GRID_COORD
    ? [minX, maxX, minY, maxY]
    : undefined;
}

function cellCount(r: readonly [number, number, number, number]): number {
  return (r[1] - r[0] + 1) * (r[3] - r[2] + 1);
}

function addToBucket<V>(map: Map<CellKey, Set<V>>, key: CellKey, item: V): void {
  let bucket = map.get(key);
  if (bucket === undefined) map.set(key, (bucket = new Set()));
  bucket.add(item);
}

function unlinkMap<V>(map: Map<CellKey, Set<V>>, cells: CellKey | CellKey[] | undefined, item: V): void {
  if (cells === undefined) return;
  const drop = (key: CellKey): void => {
    const bucket = map.get(key);
    if (bucket !== undefined) {
      bucket.delete(item);
      if (bucket.size === 0) map.delete(key);
    }
  };
  if (typeof cells !== "object") drop(cells);
  else for (let i = 0; i < cells.length; i += 1) drop(cells[i]!);
}

function linkMap<V>(
  map: Map<CellKey, Set<V>>,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  item: V,
): CellKey | CellKey[] {
  if (minX === maxX && minY === maxY) {
    const key = cellKey(minX, minY);
    addToBucket(map, key, item);
    return key;
  }
  const keys: CellKey[] = [];
  for (let cx = minX; cx <= maxX; cx += 1) {
    for (let cy = minY; cy <= maxY; cy += 1) {
      const key = cellKey(cx, cy);
      keys.push(key);
      addToBucket(map, key, item);
    }
  }
  return keys;
}

/**
 * What the memory adapter stores: the engine's three fields, plus whatever the host authored.
 *
 * Deliberately a plain intersection with an index signature, and deliberately *not* the
 * constraint the adapter is declared with: an interface with three named fields cannot
 * satisfy an index signature, so requiring one would keep a host from declaring its own
 * element type. The adapter is generic over `CanvasElement`; writing a field adds it.
 */
export type MemoryElement = CanvasElement & { readonly [field: string]: unknown };

/** What {@link memoryDocument} takes. */
export interface MemoryDocumentOptions<T extends CanvasElement> {
  /** The elements to start with, in any order. */
  readonly elements?: readonly T[];
  /**
   * Whether changes are queued until {@link MemoryDocument.flush} instead of delivering
   * in the write.
   *
   * The default (`false`) notifies synchronously, which is what a local write does. A
   * remote change in a real document arrives on its own schedule, so a test that models
   * one turns this on and flushes when it wants the change to land.
   */
  readonly deferred?: boolean;
}

/**
 * The memory adapter, with the seams a canvas suite needs beyond the port.
 *
 * It is a {@link CanvasEditableDocument}: `insert` and `delete` come from there. They are not
 * on the read port because creating an element is an application action with its own id
 * policy, and the engine never learns they exist.
 */
export interface MemoryDocument<T extends CanvasElement> extends CanvasEditableDocument<T> {
  /** Delivers every change queued while `deferred` is on. */
  flush(): void;
  /** The ids currently stored, ascending by `order` — for assertions, not for the engine. */
  ids(): readonly string[];
  /** How many times `list` has been called — the culling cost, as a number. */
  readonly listCalls: number;
}

/**
 * A canvas document backed by a Map.
 *
 * `order` is compared with `<` on the stored strings, which is position order for
 * fractional-index keys and the reason this adapter never parses one. `list` returns a
 * new array each call; the `readonly` on its return type says a caller must not mutate
 * it, and the sort is on the fresh array rather than on stored state.
 */
export function memoryDocument<T extends CanvasElement>(options: MemoryDocumentOptions<T> = {}): MemoryDocument<T> {
  const entries = new Map<string, Entry<T>>();
  const listeners = new Set<(change: CanvasChange) => void>();
  const deferred = options.deferred === true;
  const grids = LEVEL_SIZES.map(() => new Map<CellKey, Set<Entry<T>>>());
  let coarse: Map<CellKey, Set<Entry<T>>> | undefined;
  const overflow = new Set<Entry<T>>();
  const queued = new Map<string, CanvasChange["kind"]>();
  let listCalls = 0;
  let queryStamp = 0;

  const syncCoarse = (entry: Entry<T>): void => {
    if (coarse === undefined) return;
    if (entry.level === 0 || entry.level === 1) {
      const r = gridRange(entry.el.bounds, COARSE_SIZE);
      if (r !== undefined && cellCount(r) <= 16) {
        if (r[0] === r[1] && r[2] === r[3] && entry.coarseCells === cellKey(r[0], r[2])) return;
        unlinkMap(coarse, entry.coarseCells, entry);
        entry.coarseCells = linkMap(coarse, r[0], r[1], r[2], r[3], entry);
        return;
      }
    }
    if (entry.coarseCells !== undefined) {
      unlinkMap(coarse, entry.coarseCells, entry);
      entry.coarseCells = undefined;
    }
  };

  const ensureCoarse = (): Map<CellKey, Set<Entry<T>>> => {
    if (coarse !== undefined) return coarse;
    coarse = new Map();
    for (const entry of entries.values()) {
      if (entry.level === 0 || entry.level === 1) syncCoarse(entry);
    }
    return coarse;
  };

  const unlinkFine = (entry: Entry<T>): void => {
    if (entry.level === -1) {
      overflow.delete(entry);
    } else if (entry.level >= 0) {
      unlinkMap(grids[entry.level]!, entry.cells, entry);
      entry.cells = undefined;
    }
    entry.level = -2;
  };

  const indexRemove = (entry: Entry<T>): void => {
    unlinkFine(entry);
    if (coarse !== undefined && entry.coarseCells !== undefined) {
      unlinkMap(coarse, entry.coarseCells, entry);
      entry.coarseCells = undefined;
    }
  };

  const indexUpdate = (entry: Entry<T>): void => {
    const b = entry.el.bounds;
    const level = finiteSpan(b.x, b.y, b.width, b.height) ? levelFor(b.width, b.height) : -1;
    const range = level < 0 ? undefined : gridRange(b, LEVEL_SIZES[level]!);
    if (range === undefined || cellCount(range) > 16) {
      if (entry.level !== -1) {
        indexRemove(entry);
        entry.level = -1;
        overflow.add(entry);
      }
      return;
    }
    const [minX, maxX, minY, maxY] = range;
    if (minX === maxX && minY === maxY) {
      const key = cellKey(minX, minY);
      if (entry.level === level && entry.cells === key) {
        if (coarse !== undefined) syncCoarse(entry);
        return;
      }
    }
    unlinkFine(entry);
    entry.level = level;
    entry.cells = linkMap(grids[level]!, minX, maxX, minY, maxY, entry);
    if (coarse !== undefined) syncCoarse(entry);
  };

  for (const element of options.elements ?? []) {
    if (entries.has(element.id)) throw new Error(`memoryDocument: duplicate element id "${element.id}"`);
    const entry: Entry<T> = { el: element, stamp: 0, level: -2, cells: undefined, coarseCells: undefined };
    entries.set(element.id, entry);
    indexUpdate(entry);
  }

  const emit = (kind: CanvasChange["kind"], ids: readonly string[]): void => {
    if (ids.length === 0 || listeners.size === 0) return;
    const change: CanvasChange = { kind, ids };
    notifyListeners(listeners, change);
  };

  const report = (kind: CanvasChange["kind"], id: string): void => {
    if (!deferred) {
      if (listeners.size > 0) emit(kind, [id]);
      return;
    }
    const previous = queued.get(id);
    if (kind === "add" || kind === "change") {
      queued.set(id, previous === "add" ? "add" : kind);
      return;
    }
    queued.set(id, "remove");
  };

  return {
    list(rect: Rect): readonly T[] {
      listCalls += 1;
      const found: T[] = [];
      if (entries.size === 0) return found;
      if (finiteSpan(rect.x, rect.y, rect.width, rect.height)) {
        if (queryStamp === MAX_STAMP) {
          for (const entry of entries.values()) entry.stamp = 0;
          queryStamp = 0;
        }
        const stamp = ++queryStamp;
        const collectBucket = (bucket: Set<Entry<T>> | undefined): void => {
          if (bucket === undefined) return;
          for (const entry of bucket) {
            if (entry.stamp === stamp) continue;
            entry.stamp = stamp;
            if (rectsIntersect(entry.el.bounds, rect)) found.push(entry.el);
          }
        };

        let fallback = false;
        let coveredLow = false;
        const r0 = grids[0]!.size > 0 ? gridRange(rect, LEVEL_SIZES[0]) : undefined;
        const r1 = grids[1]!.size > 0 ? gridRange(rect, LEVEL_SIZES[1]) : undefined;
        const needCoarse =
          (grids[0]!.size > 0 && (r0 === undefined || cellCount(r0) > MAX_FINE_QUERY_CELLS)) ||
          (grids[1]!.size > 0 && (r1 === undefined || cellCount(r1) > MAX_FINE_QUERY_CELLS));

        if (needCoarse) {
          if (entries.size <= COARSE_BUILD_THRESHOLD) {
            fallback = true;
          } else {
            const cRange = gridRange(rect, COARSE_SIZE);
            if (cRange === undefined || cellCount(cRange) > MAX_COARSE_QUERY_TILES) {
              fallback = true;
            } else {
              const cMap = ensureCoarse();
              for (let tx = cRange[0]; tx <= cRange[1]; tx += 1) {
                for (let ty = cRange[2]; ty <= cRange[3]; ty += 1) collectBucket(cMap.get(cellKey(tx, ty)));
              }
              coveredLow = true;
            }
          }
        }

        if (!fallback) {
          for (let level = coveredLow ? 2 : 0; level < LEVEL_SIZES.length; level += 1) {
            const grid = grids[level]!;
            if (grid.size === 0) continue;
            const range = level === 0 ? r0 : level === 1 ? r1 : gridRange(rect, LEVEL_SIZES[level]!);
            if (range === undefined || cellCount(range) > MAX_FINE_QUERY_CELLS) {
              fallback = true;
              break;
            }
            for (let cx = range[0]; cx <= range[1]; cx += 1) {
              for (let cy = range[2]; cy <= range[3]; cy += 1) collectBucket(grid.get(cellKey(cx, cy)));
            }
          }
        }

        if (!fallback) {
          collectBucket(overflow);
          return found.length > 1 ? found.sort(compareOrder) : found;
        }
        found.length = 0;
      }
      for (const entry of entries.values()) {
        if (rectsIntersect(entry.el.bounds, rect)) found.push(entry.el);
      }
      return found.length > 1 ? found.sort(compareOrder) : found;
    },

    get(id: string): T | undefined {
      return entries.get(id)?.el;
    },

    has(id: string): boolean {
      return entries.has(id);
    },

    set(id: string, field: string, value: unknown): void {
      const entry = entries.get(id);
      if (entry === undefined) return;
      const next = withField(entry.el, field, value);
      if (next === entry.el) return;
      entry.el = next;
      if (isGeometryField(field) || field === "bounds") indexUpdate(entry);
      report("change", id);
    },

    subscribe(listener: (change: CanvasChange) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    insert(element: T): void {
      if (entries.has(element.id)) throw new Error(`memoryDocument: duplicate element id "${element.id}"`);
      const entry: Entry<T> = { el: element, stamp: 0, level: -2, cells: undefined, coarseCells: undefined };
      entries.set(element.id, entry);
      indexUpdate(entry);
      report("add", element.id);
    },

    delete(id: string): void {
      const entry = entries.get(id);
      if (entry === undefined) return;
      entries.delete(id);
      indexRemove(entry);
      report("remove", id);
    },

    flush(): void {
      if (queued.size === 0) return;
      const batch = [...queued.entries()];
      queued.clear();
      for (const kind of ["add", "change", "remove"] as const) {
        const ids = batch.filter(([, queuedKind]) => queuedKind === kind).map(([id]) => id);
        emit(kind, ids);
      }
    },

    ids(): readonly string[] {
      const out: T[] = [];
      for (const entry of entries.values()) out.push(entry.el);
      return out.sort(compareOrder).map((element) => element.id);
    },

    get listCalls(): number {
      return listCalls;
    },
  };
}
