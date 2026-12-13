import type { Rect } from "./types";

/**
 * A uniform grid over the board for finding what is near a point or inside a box without testing
 * every stroke. Insert and remove are O(cells covered); a query touches only the cells it covers.
 * Ids are the caller's; the grid stores boxes, not strokes.
 */
export interface InkSpatialIndex {
  /** Adds `id` with `bounds`, replacing any box it had. */
  set(id: string, bounds: Rect): void;
  delete(id: string): void;
  /** Ids whose boxes overlap `rect`, each once, in no particular order. */
  query(rect: Rect): string[];
  readonly size: number;
}

/** A grid index whose cells are `cellSize` world units square. */
export function createSpatialIndex(cellSize = 256): InkSpatialIndex {
  const cell = cellSize > 0 && Number.isFinite(cellSize) ? cellSize : 256;
  const cells = new Map<string, Set<string>>();
  const boxes = new Map<string, Rect>();

  const each = (rect: Rect, visit: (key: string) => void): void => {
    const x0 = Math.floor(rect.x / cell), y0 = Math.floor(rect.y / cell);
    const x1 = Math.floor((rect.x + rect.width) / cell), y1 = Math.floor((rect.y + rect.height) / cell);
    // A box far larger than the grid would visit millions of cells; such boxes are rare (a stroke
    // across the whole board) and live in one overflow bucket that every query also reads.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) { visit("*"); return; }
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) visit(`${x},${y}`);
  };
  const remove = (id: string): void => {
    const box = boxes.get(id);
    if (box === undefined) return;
    each(box, (key) => {
      const bucket = cells.get(key);
      bucket?.delete(id);
      if (bucket?.size === 0) cells.delete(key);
    });
    boxes.delete(id);
  };

  return {
    get size() { return boxes.size; },
    set(id, bounds) {
      remove(id);
      boxes.set(id, bounds);
      each(bounds, (key) => {
        let bucket = cells.get(key);
        if (bucket === undefined) { bucket = new Set(); cells.set(key, bucket); }
        bucket.add(id);
      });
    },
    delete: remove,
    query(rect) {
      const found = new Set<string>();
      const take = (key: string) => {
        for (const id of cells.get(key) ?? []) {
          const box = boxes.get(id)!;
          if (box.x <= rect.x + rect.width && rect.x <= box.x + box.width && box.y <= rect.y + rect.height && rect.y <= box.y + box.height) found.add(id);
        }
      };
      take("*");
      each(rect, take);
      return [...found];
    },
  };
}
