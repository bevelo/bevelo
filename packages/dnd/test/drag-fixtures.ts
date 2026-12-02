import { trackFromRects } from "@bevelo/runtime/geometry";
import type { ItemTrack } from "@bevelo/runtime/geometry";
import type { DragLayout, ListZone, TreeRules, TreeZone } from "../src/pure/state";
import { outline } from "../src/pure/tree";

export const ROW = 20;
export const WIDTH = 100;

/** Rows of ROW px stacked from content offset 0. */
export function rowsTrack(keys: readonly string[], version = 1): ItemTrack {
  const index = new Map(keys.map((key, i) => [key, i]));
  return trackFromRects(
    keys,
    (key) => ({ x: 0, y: (index.get(key) ?? 0) * ROW, width: WIDTH, height: ROW }),
    "y",
    version,
  );
}

/** A vertical list whose content starts at viewport (left, 0); zones sit side by side. */
export function listZone(id: string, keys: readonly string[], left = 0): ListZone {
  return {
    kind: "list",
    id,
    axis: "y",
    frame: { x: left, y: 0, width: WIDTH, height: 400 },
    origin: { x: left, y: 0 },
    track: rowsTrack(keys),
  };
}

/** A tree zone over `rows` given as [key, depth] in visible order. */
export function treeZone(
  id: string,
  rows: readonly (readonly [string, number])[],
  rules: Partial<Omit<TreeRules, "depthOf">> = {},
): TreeZone {
  const depth = new Map(rows);
  return {
    kind: "tree",
    id,
    axis: "y",
    frame: { x: 0, y: 0, width: 300, height: 400 },
    origin: { x: 0, y: 0 },
    track: rowsTrack(rows.map(([key]) => key)),
    indent: 24,
    outline,
    depthOf: (key) => depth.get(key) ?? 0,
    ...rules,
  };
}

export function layoutOf(...zones: DragLayout["zones"]): DragLayout {
  return { zones };
}

/** The viewport centre of row `index` in a zone whose content starts at (left, 0). */
export function rowCentre(index: number, left = 0, width = WIDTH): { x: number; y: number } {
  return { x: left + width / 2, y: index * ROW + ROW / 2 };
}
