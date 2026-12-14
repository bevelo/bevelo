import { strokeCapSpans } from "./geometry";
import type { InkStroke, Point, Rect } from "./types";

/** Something a fill cannot cross: a polyline with a width at each point. Stroke samples qualify. */
export interface InkBarrier {
  readonly path: readonly (Point & { readonly width: number })[];
}

/** A traced area: closed rings meant for an even-odd fill, and their box. */
export interface InkRegion {
  readonly rings: readonly (readonly Point[])[];
  readonly bounds: Rect;
}

/** The barrier a stroke presents to a fill, including terminal sections beyond its sample centres. */
export function strokeFillBarrier(stroke: InkStroke): InkBarrier {
  const caps = strokeCapSpans(stroke);
  const farthest = (startCap: boolean) => caps.filter((cap) => cap.start === startCap).sort((a, b) =>
    (b.b.x - b.a.x) ** 2 + (b.b.y - b.a.y) ** 2 - ((a.b.x - a.a.x) ** 2 + (a.b.y - a.a.y) ** 2),
  )[0];
  const start = farthest(true);
  const end = farthest(false);
  return {
    path: [
      ...(start === undefined ? [] : [{ ...start.b, width: 0 }]),
      ...stroke.samples,
      ...(end === undefined ? [] : [{ ...end.b, width: 0 }]),
    ],
  };
}

/** How `fillRegion` searches. Lengths are world units. */
export interface InkFillOptions {
  /** The finest raster cell. Smaller follows the ink more closely and costs more. */
  readonly cell?: number;
  /** The most cells along either side of the raster; a larger search coarsens the cell instead. */
  readonly maxCells?: number;
  /** Gaps in the ink narrower than this still hold the paint in. */
  readonly closeGaps?: number;
  /** The largest area searched around the click, as the side of a square. */
  readonly maxExtent?: number;
}

/** How `selectionOutline` traces. Lengths are world units. */
export interface InkOutlineOptions {
  /** Space between the ink and the outline. */
  readonly gap: number;
  readonly cell?: number;
  readonly maxCells?: number;
}

interface Grid {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  readonly cells: Uint8Array;
}

function barrierBounds(barrier: InkBarrier, extra: number): Rect {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of barrier.path) {
    const r = p.width / 2 + extra;
    minX = Math.min(minX, p.x - r); minY = Math.min(minY, p.y - r);
    maxX = Math.max(maxX, p.x + r); maxY = Math.max(maxY, p.y + r);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Sets every cell whose centre lies within `extra` plus half the width of the barrier's line. */
function rasterize(grid: Grid, barrier: InkBarrier, extra: number): void {
  const path = barrier.path;
  const { cell, columns, rows, cells } = grid;
  const capsule = (a: Point & { readonly width: number }, b: Point & { readonly width: number }, slack: number): void => {
    const radius = Math.max(a.width, b.width) / 2 + slack;
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - radius - grid.x) / cell));
    const x1 = Math.min(columns - 1, Math.floor((Math.max(a.x, b.x) + radius - grid.x) / cell));
    const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - radius - grid.y) / cell));
    const y1 = Math.min(rows - 1, Math.floor((Math.max(a.y, b.y) + radius - grid.y) / cell));
    const dx = b.x - a.x, dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    for (let row = y0; row <= y1; row += 1) {
      const py = grid.y + (row + 0.5) * cell;
      for (let column = x0; column <= x1; column += 1) {
        const px = grid.x + (column + 0.5) * cell;
        const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / length2));
        const ex = px - (a.x + dx * t), ey = py - (a.y + dy * t);
        const width = a.width + (b.width - a.width) * t;
        const r = width / 2 + slack;
        if (ex * ex + ey * ey <= r * r) cells[row * columns + column] = 1;
      }
    }
  };
  if (path.length === 1) capsule(path[0]!, path[0]!, extra);
  for (let index = 1; index < path.length; index += 1) {
    // Half a cell of slack so a hairline between two cell centres still blocks the fill.
    capsule(path[index - 1]!, path[index]!, extra + cell * 0.5);
  }
}

/**
 * Scanline flood fill from one cell over the cells `walls` leaves clear. Each span is filled once
 * and only span starts are queued, so the work is linear in the area rather than four pushes a cell.
 */
function flood(walls: Uint8Array, columns: number, rows: number, startColumn: number, startRow: number): { filled: Uint8Array; leaks: boolean } {
  const filled = new Uint8Array(columns * rows);
  const stack = [startColumn, startRow];
  let leaks = false;
  const open = (column: number, row: number) => walls[row * columns + column] === 0 && filled[row * columns + column] === 0;
  while (stack.length > 0) {
    const row = stack.pop()!;
    let column = stack.pop()!;
    if (!open(column, row)) continue;
    while (column > 0 && open(column - 1, row)) column -= 1;
    let above = false, below = false;
    for (; column < columns && open(column, row); column += 1) {
      filled[row * columns + column] = 1;
      if (column === 0 || column === columns - 1 || row === 0 || row === rows - 1) leaks = true;
      if (row > 0) {
        const clear = open(column, row - 1);
        if (clear && !above) stack.push(column, row - 1);
        above = clear;
      }
      if (row < rows - 1) {
        const clear = open(column, row + 1);
        if (clear && !below) stack.push(column, row + 1);
        below = clear;
      }
    }
  }
  return { filled, leaks };
}

/** Grows `filled` into wall cells next to it, `steps` times, so the paint tucks under the ink. */
function growUnder(filled: Uint8Array, walls: Uint8Array, columns: number, rows: number, steps: number): void {
  for (let step = 0; step < steps; step += 1) {
    const next = filled.slice();
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const at = row * columns + column;
        if (filled[at] === 1 || walls[at] === 0) continue;
        if ((column > 0 && filled[at - 1] === 1) || (column < columns - 1 && filled[at + 1] === 1) || (row > 0 && filled[at - columns] === 1) || (row < rows - 1 && filled[at + columns] === 1)) next[at] = 1;
      }
    }
    filled.set(next);
  }
}

/**
 * The boundary of the set cells as closed rings. Each cell edge between a set and a clear cell is
 * one directed unit edge, oriented so set cells lie to its right; following edge to edge closes
 * every ring, outer boundaries clockwise and holes counter-clockwise.
 */
function trace(cells: Uint8Array, columns: number, rows: number): number[][] {
  const stride = columns + 1;
  const outgoing = new Map<number, number[]>();
  const edges: number[] = [];
  const set = (column: number, row: number) => column >= 0 && row >= 0 && column < columns && row < rows && cells[row * columns + column] === 1;
  const add = (from: number, to: number) => {
    const index = edges.length / 2;
    edges.push(from, to);
    const list = outgoing.get(from);
    if (list === undefined) outgoing.set(from, [index]);
    else list.push(index);
  };
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!set(column, row)) continue;
      const tl = row * stride + column, tr = tl + 1, bl = tl + stride, br = bl + 1;
      if (!set(column, row - 1)) add(tl, tr);
      if (!set(column + 1, row)) add(tr, br);
      if (!set(column, row + 1)) add(br, bl);
      if (!set(column - 1, row)) add(bl, tl);
    }
  }
  const used = new Uint8Array(edges.length / 2);
  const rings: number[][] = [];
  for (let first = 0; first < used.length; first += 1) {
    if (used[first]) continue;
    const ring: number[] = [];
    let edge = first;
    for (;;) {
      used[edge] = 1;
      const from = edges[edge * 2]!;
      ring.push(from % stride, Math.floor(from / stride));
      const to = edges[edge * 2 + 1]!;
      const next = (outgoing.get(to) ?? []).find((candidate) => !used[candidate]);
      if (next === undefined) break;
      edge = next;
    }
    if (ring.length >= 6) rings.push(ring);
  }
  return rings;
}

/** A closed ring with collinear runs collapsed, then simplified to within `tolerance`. */
function simplifyRing(ring: readonly Point[], tolerance: number): Point[] {
  const corners: Point[] = [];
  for (let index = 0; index < ring.length; index += 1) {
    const before = ring[(index + ring.length - 1) % ring.length]!, at = ring[index]!, after = ring[(index + 1) % ring.length]!;
    if ((at.x - before.x) * (after.y - at.y) - (at.y - before.y) * (after.x - at.x) !== 0) corners.push(at);
  }
  if (corners.length < 4) return corners;
  // Douglas–Peucker over the open chain from the first corner round to itself.
  const chain = [...corners, corners[0]!];
  const keep = new Uint8Array(chain.length);
  keep[0] = 1;
  keep[chain.length - 1] = 1;
  const stack: [number, number][] = [[0, chain.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    const a = chain[start]!, b = chain[end]!;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    let far = -1, distance = tolerance;
    for (let index = start + 1; index < end; index += 1) {
      const p = chain[index]!;
      const d = length === 0 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / length;
      if (d > distance) { distance = d; far = index; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([start, far], [far, end]); }
  }
  const out = chain.filter((_, index) => keep[index] === 1);
  out.pop();
  return out;
}

/** Chaikin corner cutting on a closed ring: the staircase of a raster trace reads as a soft line. */
function smoothRing(ring: readonly Point[], passes: number): Point[] {
  let current = [...ring];
  for (let pass = 0; pass < passes && current.length >= 3; pass += 1) {
    const next: Point[] = [];
    for (let index = 0; index < current.length; index += 1) {
      const a = current[index]!, b = current[(index + 1) % current.length]!;
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    current = next;
  }
  return current;
}

function toRegion(grid: Grid, cells: Uint8Array, tolerance: number, smoothing: number): InkRegion | undefined {
  const rings = trace(cells, grid.columns, grid.rows)
    .map((flat) => {
      const ring: Point[] = [];
      for (let index = 0; index < flat.length; index += 2) ring.push({ x: grid.x + flat[index]! * grid.cell, y: grid.y + flat[index + 1]! * grid.cell });
      return smoothRing(simplifyRing(ring, tolerance * grid.cell), smoothing);
    })
    .filter((ring) => ring.length >= 3);
  if (rings.length === 0) return undefined;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) for (const p of ring) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  return { rings, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
}

function makeGrid(area: Rect, cell: number): Grid {
  const columns = Math.max(3, Math.ceil(area.width / cell));
  const rows = Math.max(3, Math.ceil(area.height / cell));
  return { x: area.x, y: area.y, cell, columns, rows, cells: new Uint8Array(columns * rows) };
}

/**
 * The closed area of the board around `origin` that the ink encloses, or undefined when the click
 * is on ink or the area is open. The search starts in a small window and widens, so a far stroke
 * never coarsens the raster for a small enclosure; an area that reaches the window's edge is
 * searched again in the next window, and one that reaches the largest window's edge is open.
 */
export function fillRegion(origin: Point, barriers: readonly InkBarrier[], options: InkFillOptions = {}): InkRegion | undefined {
  const finest = Math.max(0.1, options.cell ?? 1);
  const maxCells = Math.max(64, options.maxCells ?? 1024);
  const gap = Math.max(0, options.closeGaps ?? 1.5);
  const largest = Math.max(256, options.maxExtent ?? 8192);
  const boxes = barriers.map((barrier) => barrierBounds(barrier, gap));
  for (let extent = 256; extent <= largest * 2; extent *= 2) {
    const side = Math.min(extent, largest);
    const searched = { x: origin.x - side / 2, y: origin.y - side / 2, width: side, height: side };
    const grid = makeGrid(searched, Math.max(finest, side / maxCells));
    let any = false;
    let widest = 0;
    barriers.forEach((barrier, index) => {
      const box = boxes[index]!;
      if (box.x > searched.x + side || box.y > searched.y + side || box.x + box.width < searched.x || box.y + box.height < searched.y) return;
      any = true;
      for (const p of barrier.path) widest = Math.max(widest, p.width);
      rasterize(grid, barrier, gap / 2);
    });
    if (any) {
      const column = Math.floor((origin.x - grid.x) / grid.cell);
      const row = Math.floor((origin.y - grid.y) / grid.cell);
      if (grid.cells[row * grid.columns + column] === 1) return undefined;
      const { filled, leaks } = flood(grid.cells, grid.columns, grid.rows, column, row);
      if (!leaks) {
        growUnder(filled, grid.cells, grid.columns, grid.rows, Math.min(6, Math.ceil((widest / 2 + gap / 2) / grid.cell)));
        return toRegion(grid, filled, 0.6, 1);
      }
    }
    if (side >= largest) return undefined;
  }
  return undefined;
}

/**
 * The outline drawn around selected ink: the area within `gap` of any barrier, traced and softened.
 * It hugs the ink, so a selected crayon scribble shows its own shape rather than a box.
 */
export function selectionOutline(barriers: readonly InkBarrier[], options: InkOutlineOptions): InkRegion | undefined {
  if (barriers.length === 0) return undefined;
  const gap = Math.max(0, options.gap);
  let area: Rect | undefined;
  for (const barrier of barriers) {
    const box = barrierBounds(barrier, gap);
    area = area === undefined ? box : {
      x: Math.min(area.x, box.x), y: Math.min(area.y, box.y),
      width: Math.max(area.x + area.width, box.x + box.width) - Math.min(area.x, box.x),
      height: Math.max(area.y + area.height, box.y + box.height) - Math.min(area.y, box.y),
    };
  }
  if (area === undefined || !Number.isFinite(area.x)) return undefined;
  const maxCells = Math.max(32, options.maxCells ?? 600);
  const cell = Math.max(options.cell ?? 1, Math.max(area.width, area.height) / maxCells);
  const grid = makeGrid({ x: area.x - cell, y: area.y - cell, width: area.width + cell * 2, height: area.height + cell * 2 }, cell);
  for (const barrier of barriers) rasterize(grid, barrier, gap);
  return toRegion(grid, grid.cells, 0.5, 2);
}
