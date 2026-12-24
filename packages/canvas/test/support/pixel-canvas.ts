// A canvas that keeps one value per pixel, so a test can compare pictures.

import type { MemoryElement } from "../../src/memory";

export const SIZE = 48;

export interface Card extends MemoryElement {
  readonly shadow: number;
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const grids = new WeakMap<HTMLCanvasElement, { readonly width: number; readonly at: (x: number, y: number) => string }>();

/** A canvas that keeps one value per pixel, for axis-aligned fills only. */
export function pixelCanvas(width = SIZE, height = SIZE): { readonly canvas: HTMLCanvasElement; readonly pixels: () => string } {
  const canvas = window.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  let grid: string[] = Array.from({ length: width * height }, () => ".");
  let state = { scale: 1, x: 0, y: 0, clip: { left: 0, top: 0, right: width, bottom: height } as Box };
  const stack: (typeof state)[] = [];
  let path: Box = state.clip;
  const toDevice = (x: number, y: number, width: number, height: number): Box => ({
    left: Math.round(x * state.scale + state.x),
    top: Math.round(y * state.scale + state.y),
    right: Math.round((x + width) * state.scale + state.x),
    bottom: Math.round((y + height) * state.scale + state.y),
  });
  const within = (a: Box, b: Box): Box => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const put = (box: Box, value: string): void => {
    const area = within(box, state.clip);
    for (let y = area.top; y < area.bottom; y += 1) for (let x = area.left; x < area.right; x += 1) grid[y * width + x] = value;
  };
  const ctx = {
    canvas,
    fillStyle: "",
    save: () => void stack.push({ ...state }),
    restore: () => {
      state = stack.pop() ?? state;
    },
    setTransform: (a: number, _b: number, _c: number, _d: number, e: number, f: number) => {
      state = { ...state, scale: a, x: e, y: f };
    },
    translate: (x: number, y: number) => {
      state = { ...state, x: state.x + x * state.scale, y: state.y + y * state.scale };
    },
    scale: (by: number) => {
      state = { ...state, scale: state.scale * by };
    },
    beginPath: () => undefined,
    rect: (x: number, y: number, width: number, height: number) => {
      path = toDevice(x, y, width, height);
    },
    clip: () => {
      state = { ...state, clip: within(state.clip, path) };
    },
    drawImage: (image: HTMLCanvasElement, x: number, y: number, across: number, down: number) => {
      const from = grids.get(image)!;
      const area = within(toDevice(x, y, across, down), state.clip);
      for (let row = area.top; row < area.bottom; row += 1)
        for (let column = area.left; column < area.right; column += 1) {
          const value = from.at(Math.floor(((column - x) * image.width) / across), Math.floor(((row - y) * image.height) / down));
          if (value !== ".") grid[row * width + column] = value;
        }
    },
    clearRect: (x: number, y: number, width: number, height: number) => put(toDevice(x, y, width, height), "."),
    fillRect(this: { fillStyle: string }, x: number, y: number, width: number, height: number) {
      put(toDevice(x, y, width, height), this.fillStyle);
    },
  };
  grids.set(canvas, { width, at: (x, y) => grid[y * width + x]! });
  canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
  const resize = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width")!;
  Object.defineProperty(canvas, "width", {
    configurable: true,
    get: () => resize.get!.call(canvas) as number,
    set: (value: number) => {
      resize.set!.call(canvas, value);
      grid = grid.map(() => ".");
    },
  });
  return { canvas, pixels: () => grid.join("") };
}
