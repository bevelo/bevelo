// A canvas document in a Map. The reference implementation of the port.
//
// Two jobs. In tests it is what the engine suite runs against, so the suite never needs
// a real document and cannot accidentally depend on one's semantics. In an app it is
// the adapter for a canvas whose data is not synchronised at all — a playground, a
// demo, a board rebuilt from a page on every change.
//
// It is deliberately complete and deliberately simple: every method is the obvious one,
// so a disagreement between an adapter and this becomes a disagreement with the
// contract rather than two opinions. The rules it does implement are the port's, and
// they are the ones a real adapter gets wrong:
//
// - `list` filters by intersection and sorts by `order` **as a string**, so keys of
//   different lengths order correctly (`"V" < "V0"`).
// - `set` writes one field. With an element stored as an object, "one field" means
//   replacing the object with one whose field differs — the observable contract an
//   adapter over field-level merge must match.
// - `subscribe` notifies **after** the write is visible, so a listener that calls `get`
//   in the callback sees the new value.
// - A delete removes the entry and reports `remove`, after which `list`, `get` and
//   `has` all agree it is gone.
//
// @experimental — follows the engine it implements.

import { intersectRects } from "@bevelo/core";
import type { Rect } from "@bevelo/core";
import { isGeometryField, withField } from "./fields";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";

const SPATIAL_CELL_SIZE = 256;
const MAX_ELEMENT_CELLS = 256;
const MAX_QUERY_CELLS = 1024;
const MAX_GRID_COORD = 1e12;

interface CellRange {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

function cellRangeOf(bounds: Rect): CellRange | undefined {
  if (
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    return undefined;
  }
  const minX = Math.floor(bounds.x / SPATIAL_CELL_SIZE);
  const maxX = Math.floor((bounds.x + bounds.width) / SPATIAL_CELL_SIZE);
  const minY = Math.floor(bounds.y / SPATIAL_CELL_SIZE);
  const maxY = Math.floor((bounds.y + bounds.height) / SPATIAL_CELL_SIZE);
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxY) ||
    Math.abs(minX) > MAX_GRID_COORD ||
    Math.abs(maxX) > MAX_GRID_COORD ||
    Math.abs(minY) > MAX_GRID_COORD ||
    Math.abs(maxY) > MAX_GRID_COORD
  ) {
    return undefined;
  }
  return { minX, maxX, minY, maxY };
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
  const elements = new Map<string, T>();
  const listeners = new Set<(change: CanvasChange) => void>();
  const deferred = options.deferred === true;
  // Spatial hash grid for sublinear rect queries. Huge or non-finite boxes fall into `overflow`.
  const grid = new Map<string, Set<string>>();
  const elementCells = new Map<string, string[]>();
  const overflow = new Set<string>();
  // Queued while deferred: id → the kind of change, last one wins. A `change` after an
  // `add` is still an `add` (the element was not there before), and a `remove`
  // supersedes everything, because that is what the document looks like by the time
  // anyone reads it.
  const queued = new Map<string, CanvasChange["kind"]>();
  let listCalls = 0;

  const indexRemove = (id: string): void => {
    overflow.delete(id);
    const cells = elementCells.get(id);
    if (cells === undefined) return;
    elementCells.delete(id);
    for (const key of cells) {
      const bucket = grid.get(key);
      if (bucket === undefined) continue;
      bucket.delete(id);
      if (bucket.size === 0) grid.delete(key);
    }
  };

  const indexAdd = (element: T): void => {
    indexRemove(element.id);
    const range = cellRangeOf(element.bounds);
    if (range === undefined) {
      overflow.add(element.id);
      return;
    }
    const cols = range.maxX - range.minX + 1;
    const rows = range.maxY - range.minY + 1;
    if (cols * rows > MAX_ELEMENT_CELLS) {
      overflow.add(element.id);
      return;
    }
    const keys: string[] = [];
    for (let cx = range.minX; cx <= range.maxX; cx += 1) {
      for (let cy = range.minY; cy <= range.maxY; cy += 1) {
        const key = `${cx}:${cy}`;
        keys.push(key);
        let bucket = grid.get(key);
        if (bucket === undefined) {
          bucket = new Set();
          grid.set(key, bucket);
        }
        bucket.add(element.id);
      }
    }
    elementCells.set(element.id, keys);
  };

  // The same rule `insert` applies: a second element under one id is an error at the point it
  // is introduced, not a silent overwrite that the engine would later erase the wrong box for.
  for (const element of options.elements ?? []) {
    if (elements.has(element.id)) throw new Error(`memoryDocument: duplicate element id "${element.id}"`);
    elements.set(element.id, element);
    indexAdd(element);
  }

  const emit = (kind: CanvasChange["kind"], ids: readonly string[]): void => {
    if (ids.length === 0) return;
    const change: CanvasChange = { kind, ids };
    for (const listener of [...listeners]) listener(change);
  };

  const report = (kind: CanvasChange["kind"], id: string): void => {
    if (!deferred) {
      emit(kind, [id]);
      return;
    }
    // The queue records what the document looks like *now*, not the sequence of writes. A
    // delete followed by a re-add in one batch is an add: the element is there, at its new
    // box, and a listener told "remove" would erase it and never paint it again — the
    // element stays invisible until something else dirties its box.
    //
    // `add` therefore always wins except over another `add`, and `remove` only stands when it
    // is the last thing that happened. Delivered in add → change → remove order below, a
    // listener that reads `get` in a callback sees the state its kind describes.
    const previous = queued.get(id);
    if (kind === "add" || kind === "change") {
      queued.set(id, previous === "add" ? "add" : kind);
      return;
    }
    queued.set(id, "remove");
  };

  const byOrder = (left: T, right: T): number =>
    left.order < right.order ? -1 : left.order > right.order ? 1 : 0;

  return {
    list(rect: Rect): readonly T[] {
      listCalls += 1;
      const found: T[] = [];
      const range = cellRangeOf(rect);
      if (range !== undefined && (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1) <= MAX_QUERY_CELLS) {
        const seen = new Set<string>();
        for (let cx = range.minX; cx <= range.maxX; cx += 1) {
          for (let cy = range.minY; cy <= range.maxY; cy += 1) {
            const bucket = grid.get(`${cx}:${cy}`);
            if (bucket === undefined) continue;
            for (const id of bucket) {
              if (seen.has(id)) continue;
              seen.add(id);
              const element = elements.get(id);
              if (element !== undefined && intersectRects(element.bounds, rect) !== undefined) found.push(element);
            }
          }
        }
        for (const id of overflow) {
          if (seen.has(id)) continue;
          seen.add(id);
          const element = elements.get(id);
          if (element !== undefined && intersectRects(element.bounds, rect) !== undefined) found.push(element);
        }
        return found.sort(byOrder);
      }
      for (const element of elements.values()) {
        // Half-open intersection, the rule `intersectRects` already implements: a box
        // that only touches `rect` is not returned. Reusing it rather than comparing
        // edges here is what keeps this adapter and the dirty batch from disagreeing.
        if (intersectRects(element.bounds, rect) !== undefined) found.push(element);
      }
      return found.sort(byOrder);
    },

    get(id: string): T | undefined {
      return elements.get(id);
    },

    has(id: string): boolean {
      return elements.has(id);
    },

    set(id: string, field: string, value: unknown): void {
      const existing = elements.get(id);
      if (existing === undefined) return;
      // One field: the stored object is replaced by one whose field differs, which is the
      // observable shape of a field-level merge register. A geometry field (`x`, `y`, `width`,
      // `height`) replaces that component of `bounds` (fields.ts).
      const next = withField(existing, field, value);
      if (next === existing) return;
      elements.set(id, next);
      if (isGeometryField(field) || field === "bounds") indexAdd(next);
      report("change", id);
    },

    subscribe(listener: (change: CanvasChange) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    insert(element: T): void {
      if (elements.has(element.id)) throw new Error(`memoryDocument: duplicate element id "${element.id}"`);
      elements.set(element.id, element);
      indexAdd(element);
      report("add", element.id);
    },

    delete(id: string): void {
      if (!elements.delete(id)) return;
      indexRemove(id);
      report("remove", id);
    },

    flush(): void {
      if (queued.size === 0) return;
      const batch = [...queued.entries()];
      queued.clear();
      // Adds first, then changes, then removes: a listener that reads the document in a
      // callback sees a state consistent with the kind it was told about.
      for (const kind of ["add", "change", "remove"] as const) {
        const ids = batch.filter(([, queuedKind]) => queuedKind === kind).map(([id]) => id);
        emit(kind, ids);
      }
    },

    ids(): readonly string[] {
      return [...elements.values()].sort(byOrder).map((element) => element.id);
    },

    get listCalls(): number {
      return listCalls;
    },
  };
}
