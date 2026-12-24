// The tile layer: elements painted once into square surfaces, then moved, stretched and repaired.
//
// A pan or a zoom paints no element. Each sheet holds the tiles of one scale:
//
// - the current sheet, painted at the exact scale once the zoom has rested;
// - the previous one, so that going back is immediate;
// - an overview of the whole document, which fills every area the other two do not cover.
//
// A changed element repaints only the area it left and the area it now covers, in the tiles that
// area touches. Tiles that are not on screen repair themselves when they are next shown.
//
// @experimental — may change in any minor release.

import { intersectRects, unionRect } from "./surface";
import type { Camera, Rect, Size } from "./surface";
import { WHOLE, outset, rectsIntersect } from "./geometry";
import type { CanvasChange } from "./types";

/** Settings of the tile layer. */
export interface CanvasTileOptions {
  /** With more elements than this in the window, the engine paints through tiles; otherwise directly. Defaults to 64. */
  readonly from?: number | undefined;
  /** The most memory tiles may take, in bytes. Tiles on screen and the overview are always kept. Defaults to 256 MB. */
  readonly maxBytes?: number | undefined;
  /** How long one frame may spend painting tiles, in milliseconds. Defaults to 7. */
  readonly frameMs?: number | undefined;
  /** How long the scale must rest before tiles are painted at it, in milliseconds. Defaults to 100. */
  readonly settleMs?: number | undefined;
  /** The side of a tile in device pixels. Defaults to 512. */
  readonly side?: number | undefined;
  readonly now?: (() => number) | undefined;
  readonly createCanvas?: ((width: number, height: number) => HTMLCanvasElement) | undefined;
}

/** Where a tile layer reads elements and how it paints one. An element is a value: a change replaces it. */
export interface TileSource<T> {
  /** Every element that may paint into a world rect at a scale, in paint order. */
  list(rect: Rect, scale: number): readonly T[];
  /** The world rect an element paints at a scale. */
  area(element: T, scale: number): Rect;
  draw(ctx: CanvasRenderingContext2D, element: T, scale: number): void;
}

/** What one composed frame did. */
export interface TileFrame {
  readonly drawn: number;
  /** Whether another frame would show more. */
  readonly pending: boolean;
}

export interface TileLayer<T> {
  /** Paints what the time allows, then draws the window into a cleared context. */
  compose(ctx: CanvasRenderingContext2D, camera: Camera, ratio: { readonly x: number; readonly y: number }): TileFrame;
  /** Paints the overview ahead of need, without drawing anything. */
  warm(camera: Camera, ratio: { readonly x: number; readonly y: number }, size: Size): TileFrame;
  /** An element was added, replaced or, without `next`, removed. */
  change(kind: CanvasChange["kind"], id: string, next: T | undefined): void;
  /** Everything may look different; old tiles stay on screen until their replacement is ready. */
  invalidate(): void;
  /** How many elements the document holds. */
  total(): number;
  bytes(): number;
  /** Gives back every tile the last frame did not draw, except the overview. */
  trim(): void;
  destroy(): void;
}

const SPARE_TILES = 8;
const MOST_REPAIRS = 8;
const ELEMENTS_PER_STEP = 8;
/** An element may paint a few device pixels more at one scale than at another. */
const EDGE_PIXELS = 8;

interface Tile {
  readonly column: number;
  readonly row: number;
  canvas: HTMLCanvasElement;
  dirty: Rect[];
  stale: boolean;
  used: number;
}

interface Sheet {
  readonly x: number;
  readonly y: number;
  readonly tiles: Map<string, Tile>;
}

interface Cell {
  readonly sheet: Sheet;
  readonly column: number;
  readonly row: number;
}

interface Job extends Cell {
  readonly canvas: HTMLCanvasElement;
  readonly work: Generator<void>;
}

const keyOf = (column: number, row: number): string => `${column}/${row}`;
const sameCell = (a: Cell, b: Cell): boolean => a.sheet === b.sheet && a.column === b.column && a.row === b.row;

export function createTileLayer<T extends { readonly id: string }>(source: TileSource<T>, options: CanvasTileOptions = {}): TileLayer<T> {
  const side = options.side ?? 512;
  const tileBytes = side * side * 4;
  const maxBytes = options.maxBytes ?? 256 * 1024 * 1024;
  const frameMs = options.frameMs ?? 7;
  const settleMs = options.settleMs ?? 100;
  const now = options.now ?? (() => performance.now());
  const createCanvas =
    options.createCanvas ??
    ((width: number, height: number) => {
      const canvas = globalThis.document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      return canvas;
    });
  const cellArea = ({ sheet, column, row }: Cell): Rect => ({
    x: (column * side) / sheet.x,
    y: (row * side) / sheet.y,
    width: side / sheet.x,
    height: side / sheet.y,
  });

  const spare: HTMLCanvasElement[] = [];
  const seen = new Map<string, T>();
  let made = 0;
  let clock = 0;
  let drawn = 0;
  let job: Job | undefined;
  let overview: Sheet | undefined;
  let current: Sheet | undefined;
  let previous: Sheet | undefined;
  let zoomedAt = Number.NEGATIVE_INFINITY;
  let lastScale = 0;
  let extent: Rect | undefined;
  let counted = false;
  let count = 0;

  const surface = (): HTMLCanvasElement => {
    const free = spare.pop();
    if (free !== undefined) return free;
    made += 1;
    return createCanvas(side, side);
  };

  const release = (canvas: HTMLCanvasElement): void => {
    if (spare.length < SPARE_TILES) {
      spare.push(canvas);
      return;
    }
    canvas.width = 0;
    canvas.height = 0;
    made -= 1;
  };

  const drop = (sheet: Sheet | undefined): void => {
    if (sheet === undefined) return;
    if (job?.sheet === sheet) abandon();
    for (const tile of sheet.tiles.values()) release(tile.canvas);
    sheet.tiles.clear();
  };

  const abandon = (): void => {
    if (job === undefined) return;
    release(job.canvas);
    job = undefined;
  };

  const sheets = (): Sheet[] => [overview, previous, current].filter((sheet) => sheet !== undefined);

  const grow = (element: T, scale: number): void => {
    const area = source.area(element, scale);
    extent = extent === undefined ? area : unionRect(extent, area);
  };

  const measure = (scale: number): void => {
    if (counted) return;
    counted = true;
    const all = source.list(WHOLE, scale);
    count = all.length;
    extent = undefined;
    for (const element of all) grow(element, scale);
  };

  /** Keeps an overview at the scale that fits the whole document, once there is more to see than a window of elements. */
  const keepOverview = (scale: number, width: number, height: number): void => {
    if (extent === undefined || width <= 0 || height <= 0) return;
    const fit = Math.min(scale, width / extent.width, height / extent.height);
    if (!(fit > 0) || !Number.isFinite(fit)) return;
    if (overview !== undefined && fit >= overview.x / 2) return;
    drop(overview);
    overview = { x: fit, y: fit, tiles: new Map() };
  };

  const paintInto = (ctx: CanvasRenderingContext2D, cell: Cell, elements: Iterable<T>): Generator<void> => {
    const { sheet } = cell;
    return (function* () {
      const area = cellArea(cell);
      let since = 0;
      for (const element of elements) {
        seen.set(element.id, element);
        if (!rectsIntersect(source.area(element, sheet.x), area)) continue;
        ctx.save();
        try {
          ctx.setTransform(sheet.x, 0, 0, sheet.y, -cell.column * side, -cell.row * side);
          source.draw(ctx, element, sheet.x);
        } finally {
          ctx.restore();
        }
        drawn += 1;
        since += 1;
        if (since % ELEMENTS_PER_STEP === 0) yield;
      }
    })();
  };

  const start = (cell: Cell): Job => {
    const canvas = surface();
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, side, side);
    return { sheet: cell.sheet, column: cell.column, row: cell.row, canvas, work: paintInto(ctx, cell, source.list(cellArea(cell), cell.sheet.x)) };
  };

  const finish = (done: Job): void => {
    const key = keyOf(done.column, done.row);
    const old = done.sheet.tiles.get(key);
    if (old !== undefined) release(old.canvas);
    done.sheet.tiles.set(key, { column: done.column, row: done.row, canvas: done.canvas, dirty: [], stale: false, used: clock });
  };

  const repair = (sheet: Sheet, tile: Tile): void => {
    const cell = { sheet, column: tile.column, row: tile.row };
    const left = tile.column * side;
    const top = tile.row * side;
    const ctx = tile.canvas.getContext("2d")!;
    const areas = tile.dirty;
    tile.dirty = [];
    for (const area of areas) {
      const x = Math.max(0, Math.floor(area.x * sheet.x) - 1 - left);
      const y = Math.max(0, Math.floor(area.y * sheet.y) - 1 - top);
      const right = Math.min(side, Math.ceil((area.x + area.width) * sheet.x) + 1 - left);
      const bottom = Math.min(side, Math.ceil((area.y + area.height) * sheet.y) + 1 - top);
      if (right <= x || bottom <= y) continue;
      const world = { x: (x + left) / sheet.x, y: (y + top) / sheet.y, width: (right - x) / sheet.x, height: (bottom - y) / sheet.y };
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(x, y, right - x, bottom - y);
        ctx.clip();
        ctx.clearRect(x, y, right - x, bottom - y);
        const touching = source.list(world, sheet.x).filter((element) => rectsIntersect(source.area(element, sheet.x), world));
        const work = paintInto(ctx, cell, touching);
        while (work.next().done !== true);
      } finally {
        ctx.restore();
      }
    }
  };

  const cellsIn = (sheet: Sheet, window: Rect): Cell[] => {
    const inside = extent === undefined ? undefined : intersectRects(window, outset(extent, EDGE_PIXELS / Math.min(sheet.x, sheet.y)));
    if (inside === undefined) return [];
    const cells: Cell[] = [];
    const lastColumn = Math.ceil(((inside.x + inside.width) * sheet.x) / side);
    const lastRow = Math.ceil(((inside.y + inside.height) * sheet.y) / side);
    for (let row = Math.floor((inside.y * sheet.y) / side); row < lastRow; row += 1) {
      for (let column = Math.floor((inside.x * sheet.x) / side); column < lastColumn; column += 1) cells.push({ sheet, column, row });
    }
    return cells;
  };

  const tileAt = ({ sheet, column, row }: Cell): Tile | undefined => sheet.tiles.get(keyOf(column, row));
  const unfinished = (cell: Cell): boolean => tileAt(cell)?.stale !== false;

  /** Whether tiles of a sheet cover a world rect without a gap, counting only cells that hold a tile. */
  const hides = (sheet: Sheet, area: Rect): boolean => {
    const lastColumn = Math.ceil(((area.x + area.width) * sheet.x) / side);
    const lastRow = Math.ceil(((area.y + area.height) * sheet.y) / side);
    const firstColumn = Math.floor((area.x * sheet.x) / side);
    const firstRow = Math.floor((area.y * sheet.y) / side);
    if ((lastColumn - firstColumn) * (lastRow - firstRow) > sheet.tiles.size) return false;
    for (let row = firstRow; row < lastRow; row += 1)
      for (let column = firstColumn; column < lastColumn; column += 1) if (!sheet.tiles.has(keyOf(column, row))) return false;
    return true;
  };

  const nearestFirst = (cells: Cell[], window: Rect): Cell[] => {
    const x = window.x + window.width / 2;
    const y = window.y + window.height / 2;
    const away = (cell: Cell): number => {
      const area = cellArea(cell);
      return Math.hypot(area.x + area.width / 2 - x, area.y + area.height / 2 - y);
    };
    return cells.sort((a, b) => away(a) - away(b));
  };

  const paintTiles = (wanted: Cell[], started: number): void => {
    if (job !== undefined && !wanted.some((cell) => sameCell(cell, job!))) abandon();
    if (job !== undefined) wanted.unshift(...wanted.splice(wanted.findIndex((cell) => sameCell(cell, job!)), 1));
    while (wanted.length > 0) {
      job ??= start(wanted[0]!);
      if (job.work.next().done === true) {
        const done = job;
        job = undefined;
        finish(done);
        wanted.shift();
      }
      if (now() - started >= frameMs) return;
    }
  };

  /** Repairs hidden overview tiles while time is left, so that zooming out finds them ready. */
  const repairOverview = (started: number): boolean => {
    if (overview === undefined) return false;
    let repaired = false;
    for (const tile of overview.tiles.values()) {
      if (tile.dirty.length === 0) continue;
      if (repaired && now() - started >= frameMs) return true;
      repair(overview, tile);
      repaired = true;
    }
    return false;
  };

  const windowOf = (camera: Camera, ratio: { readonly x: number; readonly y: number }, width: number, height: number): Rect => ({
    x: -camera.offset.x / camera.scale,
    y: -camera.offset.y / camera.scale,
    width: width / ratio.x / camera.scale,
    height: height / ratio.y / camera.scale,
  });

  const evict = (limit = maxBytes): void => {
    if (made * tileBytes <= limit) return;
    while (spare.length > 0) {
      const canvas = spare.pop()!;
      canvas.width = 0;
      canvas.height = 0;
      made -= 1;
    }
    const idle = [previous, current]
      .flatMap((sheet) => (sheet === undefined || sheet === overview ? [] : [...sheet.tiles].map(([key, tile]) => ({ sheet, key, tile }))))
      .filter(({ tile }) => tile.used !== clock)
      .sort((a, b) => a.tile.used - b.tile.used);
    for (const { sheet, key, tile } of idle) {
      if (made * tileBytes <= limit) return;
      sheet.tiles.delete(key);
      tile.canvas.width = 0;
      tile.canvas.height = 0;
      made -= 1;
    }
  };

  const showAt = (x: number, y: number): Sheet => {
    if (current !== undefined && current.x === x && current.y === y) return current;
    abandon();
    if (previous !== undefined && previous.x === x && previous.y === y) {
      [current, previous] = [previous, current];
      return current;
    }
    drop(previous);
    previous = current;
    current = { x, y, tiles: new Map() };
    return current;
  };

  return {
    compose(ctx, camera, ratio) {
      clock += 1;
      drawn = 0;
      const started = now();
      const { width, height } = ctx.canvas;
      const x = camera.scale * ratio.x;
      const y = camera.scale * ratio.y;
      measure(x);
      if (lastScale !== 0 && lastScale !== camera.scale) zoomedAt = started;
      lastScale = camera.scale;
      const zooming = started - zoomedAt < settleMs;
      const sheet = zooming && current !== undefined ? current : showAt(x, y);
      keepOverview(ratio.x, width, height);

      const window = windowOf(camera, ratio, width, height);
      const missingOverview = overview === undefined || extent === undefined ? [] : cellsIn(overview, extent).filter(unfinished);
      const wanted = zooming ? [] : nearestFirst(cellsIn(sheet, window).filter(unfinished), window);
      wanted.push(...nearestFirst(missingOverview, window));
      paintTiles(wanted, started);

      const covers = cellsIn(sheet, window).every((cell) => tileAt(cell) !== undefined);
      const stack = covers ? [sheet] : [...new Set([overview, previous, sheet])].filter((each) => each !== undefined);
      const offsetX = camera.offset.x * ratio.x;
      const offsetY = camera.offset.y * ratio.y;
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        for (const each of stack) {
          const exact = each.x === x && each.y === y;
          const across = (column: number): number => (exact ? column * side + Math.round(offsetX) : Math.round((column * side * x) / each.x + offsetX));
          const down = (row: number): number => (exact ? row * side + Math.round(offsetY) : Math.round((row * side * y) / each.y + offsetY));
          const above = stack.slice(stack.indexOf(each) + 1);
          for (const tile of each.tiles.values()) {
            const left = across(tile.column);
            const top = down(tile.row);
            const right = across(tile.column + 1);
            const bottom = down(tile.row + 1);
            if (left >= width || top >= height || right <= 0 || bottom <= 0) continue;
            const shown = intersectRects(cellArea({ sheet: each, column: tile.column, row: tile.row }), window);
            if (shown !== undefined && above.some((upper) => hides(upper, shown))) continue;
            tile.used = clock;
            if (tile.dirty.length > 0) repair(each, tile);
            if (each !== stack[0]) ctx.clearRect(left, top, right - left, bottom - top);
            ctx.drawImage(tile.canvas, left, top, right - left, bottom - top);
          }
        }
      } finally {
        ctx.restore();
      }
      evict();
      const repairing = !zooming && wanted.length === 0 && repairOverview(started);
      return { drawn, pending: zooming || wanted.length > 0 || repairing };
    },

    warm(camera, ratio, size) {
      clock += 1;
      drawn = 0;
      const started = now();
      measure(camera.scale * ratio.x);
      const width = size.width * ratio.x;
      const height = size.height * ratio.y;
      keepOverview(ratio.x, width, height);
      if (overview === undefined || extent === undefined) return { drawn, pending: false };
      const wanted = nearestFirst(cellsIn(overview, extent).filter(unfinished), windowOf(camera, ratio, width, height));
      paintTiles(wanted, started);
      const repairing = wanted.length === 0 && repairOverview(started);
      return { drawn, pending: wanted.length > 0 || repairing };
    },

    change(kind, id, next) {
      const old = seen.get(id);
      if (next === undefined) seen.delete(id);
      else if (old !== undefined) seen.set(id, next);
      if (!counted) return;
      if (kind === "add") count += 1;
      else if (kind === "remove") count -= 1;
      if (next !== undefined) grow(next, lastScale || 1);
      for (const sheet of sheets()) {
        const areas = [old, next].flatMap((element) => (element === undefined ? [] : [source.area(element, sheet.x)]));
        for (const tile of sheet.tiles.values()) {
          const cell = cellArea({ sheet, column: tile.column, row: tile.row });
          const touching = areas.filter((area) => rectsIntersect(area, cell));
          if (touching.length === 0) continue;
          tile.dirty.push(...touching);
          if (tile.dirty.length > MOST_REPAIRS) tile.dirty = [tile.dirty.reduce(unionRect)];
        }
        if (job?.sheet === sheet && areas.some((area) => rectsIntersect(area, cellArea(job!)))) abandon();
      }
    },

    invalidate() {
      abandon();
      counted = false;
      for (const sheet of sheets()) for (const tile of sheet.tiles.values()) tile.stale = true;
    },

    total() {
      measure(1);
      return count;
    },

    bytes: () => made * tileBytes,

    trim() {
      abandon();
      evict(0);
    },

    destroy() {
      abandon();
      for (const sheet of sheets()) drop(sheet);
      overview = undefined;
      previous = undefined;
      current = undefined;
      for (const canvas of spare.splice(0)) {
        canvas.width = 0;
        canvas.height = 0;
      }
      made = 0;
      seen.clear();
    },
  };
}
