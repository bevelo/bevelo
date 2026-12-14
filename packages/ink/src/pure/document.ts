import { applyMatrix, matrixRotation, matrixScale, pathTouchesStroke } from "./geometry";
import type { InkErasure, InkFill, InkMatrix, InkStroke, Point } from "./types";

// Ink edits as pure functions over arrays of strokes and fills. Each returns a new array and new
// objects only for what changed, so a renderer that caches by object identity redraws exactly the
// strokes an edit touched.

/** Strokes with `ids` removed: the object eraser, delete and cut. */
export function removeStrokes(strokes: readonly InkStroke[], ids: Iterable<string>): InkStroke[] {
  const drop = new Set(ids);
  return strokes.filter((stroke) => !drop.has(stroke.id));
}

/** Strokes with `ids` repainted in `color`, and in `opacity` when given. */
export function recolorStrokes(strokes: readonly InkStroke[], ids: Iterable<string>, color: string, opacity?: number): InkStroke[] {
  const take = new Set(ids);
  return strokes.map((stroke) => (take.has(stroke.id) ? { ...stroke, color, ...(opacity === undefined ? {} : { opacity }) } : stroke));
}

/** Strokes with `ids` put in one group, so they select and move as one drawing. */
export function groupStrokes(strokes: readonly InkStroke[], ids: Iterable<string>, group: string): InkStroke[] {
  const take = new Set(ids);
  return strokes.map((stroke) => (take.has(stroke.id) ? { ...stroke, group } : stroke));
}

/** Strokes with `group` dissolved back into separate strokes. */
export function ungroupStrokes(strokes: readonly InkStroke[], group: string): InkStroke[] {
  return strokes.map((stroke) => {
    if (stroke.group !== group) return stroke;
    const { group: _dropped, ...rest } = stroke;
    return rest;
  });
}

/** `ids` grown to whole groups: picking one stroke of a drawing picks the drawing. */
export function expandToGroups(strokes: readonly InkStroke[], ids: Iterable<string>): Set<string> {
  const picked = new Set(ids);
  const groups = new Set<string>();
  for (const stroke of strokes) if (picked.has(stroke.id) && stroke.group !== undefined) groups.add(stroke.group);
  for (const stroke of strokes) if (stroke.group !== undefined && groups.has(stroke.group)) picked.add(stroke.id);
  return picked;
}

/**
 * Strokes with the area under an eraser path cut away. Only strokes the path touches get a new
 * object (with the erasure appended); the rest are returned as they were.
 */
export function erasePixels(strokes: readonly InkStroke[], erasure: InkErasure): InkStroke[] {
  return strokes.map((stroke) =>
    pathTouchesStroke(erasure.path, erasure.width / 2, stroke) ? { ...stroke, erasures: [...(stroke.erasures ?? []), erasure] } : stroke,
  );
}

/** The ids of strokes an object eraser dragged along `path` with half-width `radius` takes. */
export function strokesTouchedBy(strokes: readonly InkStroke[], path: readonly Point[], radius: number): string[] {
  return strokes.filter((stroke) => pathTouchesStroke(path, radius, stroke)).map((stroke) => stroke.id);
}

/**
 * Strokes with `ids` moved, scaled or rotated by `matrix`. Widths scale with the matrix, an oval
 * nib turns with it, and earlier erasures move with the stroke they cut.
 */
export function transformStrokes(strokes: readonly InkStroke[], ids: Iterable<string>, matrix: InkMatrix): InkStroke[] {
  const take = new Set(ids);
  const scale = matrixScale(matrix);
  const turn = matrixRotation(matrix);
  return strokes.map((stroke) => {
    if (!take.has(stroke.id)) return stroke;
    return {
      ...stroke,
      size: stroke.size * scale,
      nibAngle: stroke.nibAngle + turn,
      samples: stroke.samples.map((sample) => ({
        ...sample,
        ...applyMatrix(matrix, sample),
        width: sample.width * scale,
        ...(sample.width2 === undefined ? {} : { width2: sample.width2 * scale }),
        ...(sample.edgeWidth === undefined ? {} : { edgeWidth: sample.edgeWidth * scale }),
        angle: sample.angle + turn,
      })),
      ...(stroke.erasures === undefined
        ? {}
        : { erasures: stroke.erasures.map((erasure) => ({ ...erasure, width: erasure.width * scale, path: erasure.path.map((point) => applyMatrix(matrix, point)) })) }),
    };
  });
}

/** Fills with `ids` moved, scaled or rotated by `matrix`. */
export function transformFills(fills: readonly InkFill[], ids: Iterable<string>, matrix: InkMatrix): InkFill[] {
  const take = new Set(ids);
  return fills.map((fill) => {
    if (!take.has(fill.id)) return fill;
    const rings = fill.rings.map((ring) => ring.map((point) => applyMatrix(matrix, point)));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const ring of rings) for (const p of ring) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
    return { ...fill, rings, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
  });
}
