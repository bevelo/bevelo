// Two stub 2D contexts for the image paint path, shared by the drawImage suites.
//
// jsdom has no rasteriser, so these record instead of drawing. `spy` records what a call did: each
// method call with its arguments, each property write, each save and restore, and the state the
// context holds when drawImage runs. `machine` models canvas state for real: save copies the state,
// restore puts it back, and a clip or a filter written inside a save is gone after the restore. A
// test that asks whether one element leaks into the next needs the second, because only it can say
// what the next element would be painted with.

import type { Rect } from "../../src/surface";

/** One call the stub context received, with the context state at that moment for drawImage. */
export interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
  /** The image-relevant state in effect when drawImage ran. Empty for other calls. */
  readonly state: Partial<ImageState>;
}

export interface ImageState {
  readonly globalAlpha: number;
  readonly shadowColor: string;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
  readonly shadowBlur: number;
  readonly imageSmoothingEnabled: boolean;
  readonly imageSmoothingQuality: string;
  readonly filter: string;
}

export interface Spy {
  readonly ctx: CanvasRenderingContext2D;
  /** Painting and path calls, in order. Save and restore are not calls: see `order`. */
  readonly calls: Call[];
  /** Every property write, in order. Reads do not appear here. */
  readonly writes: Array<{ readonly key: string; readonly value: unknown }>;
  /** Every save, restore, write and call in one sequence, so a test can say what came before what. */
  readonly order: string[];
  /** Saves that have not been restored. Zero after a call that finished, error or not. */
  readonly open: () => number;
}

export interface SpyOptions {
  /** What `getTransform` returns, so a test can put a scale on the context the way a camera does. */
  readonly transform?: { readonly a: number; readonly b: number; readonly c: number; readonly d: number; readonly e: number; readonly f: number };
  /** The named method throws, to test the cleanup path. */
  readonly throwOn?: string;
  /** The context has no `filter` property, as on a platform without one. */
  readonly withoutFilter?: boolean;
}

/** The painting methods a shape or image could reach. The stub records each one. */
const PAINTING = [
  "setLineDash",
  "fillRect",
  "strokeRect",
  "fill",
  "stroke",
  "beginPath",
  "ellipse",
  "roundRect",
  "clip",
  "drawImage",
];

const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/**
 * A recording context with the state drawImage reads and writes.
 *
 * Property writes go through a proxy so the test sees every write, not only the ones it expects.
 */
export function spy(options: SpyOptions = {}): Spy {
  const calls: Call[] = [];
  const writes: Array<{ readonly key: string; readonly value: unknown }> = [];
  const order: string[] = [];
  const transform = options.transform ?? IDENTITY;
  let open = 0;
  const target: Record<string, unknown> = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    shadowColor: "transparent",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
    getTransform: () => transform,
    save: () => {
      open += 1;
      order.push("save");
    },
    restore: () => {
      open -= 1;
      order.push("restore");
    },
  };
  if (options.withoutFilter !== true) target.filter = "none";
  const snapshot = (): Partial<ImageState> => ({
    globalAlpha: target.globalAlpha as number,
    shadowColor: target.shadowColor as string,
    shadowOffsetX: target.shadowOffsetX as number,
    shadowOffsetY: target.shadowOffsetY as number,
    shadowBlur: target.shadowBlur as number,
    imageSmoothingEnabled: target.imageSmoothingEnabled as boolean,
    imageSmoothingQuality: target.imageSmoothingQuality as string,
    ...(options.withoutFilter === true ? {} : { filter: target.filter as string }),
  });
  for (const name of PAINTING) {
    target[name] = (...args: unknown[]) => {
      order.push(`call:${name}`);
      calls.push({ name, args, state: name === "drawImage" ? snapshot() : {} });
      if (options.throwOn === name) throw new Error(`platform refused ${name}`);
    };
  }
  const ctx = new Proxy(target, {
    set(object, key, value) {
      writes.push({ key: String(key), value });
      order.push(`set:${String(key)}`);
      object[String(key)] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, writes, order, open: () => open };
}

/** The drawImage calls, in order. */
export function draws(spied: Spy): Call[] {
  return spied.calls.filter((call) => call.name === "drawImage");
}

/** The destination rect drawImage was given: the four numbers after the source. */
export function destinationOf(call: Call): number[] {
  return call.args.slice(1).map((value) => Number(value));
}

/** A source with the fields the platform reports for its type. Stubs are cast; the real types are checked in the suites. */
export function source(fields: Record<string, unknown>): CanvasImageSource {
  return fields as unknown as CanvasImageSource;
}

/** A context state, as a plain record: every property that is not a method. */
export type StateRecord = Record<string, unknown>;

/** One painting call on the machine, with the state it ran in. */
export interface Paint {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly state: StateRecord;
}

export interface Machine {
  readonly ctx: CanvasRenderingContext2D;
  /** Every painting call, in order, with the state at the moment it ran. */
  readonly paints: Paint[];
  /** Saves that have not been restored. */
  readonly open: () => number;
  /** Restores that had no save to undo. */
  readonly stray: () => number;
}

const PAINTS = ["fill", "fillRect", "stroke", "strokeRect", "fillText", "strokeText", "drawImage"];
const PATH_OPS = ["beginPath", "ellipse", "roundRect", "rect", "moveTo", "lineTo", "closePath", "quadraticCurveTo", "setLineDash"];

/**
 * A context that holds canvas state the way a platform does.
 *
 * `save` pushes a copy of the state, `restore` pops it back. `clip` sets `clipped`, and a painting call
 * records the whole state it ran in. Path operations do nothing: only the state matters to these tests.
 * `throwOn` makes one painting call throw, to test that a failure still leaves the state restored.
 */
export function machine(options: { readonly throwOn?: string } = {}): Machine {
  const stack: StateRecord[] = [];
  const paints: Paint[] = [];
  let stray = 0;
  const stateOf = (): StateRecord =>
    Object.fromEntries(Object.entries(ctx).filter(([, value]) => typeof value !== "function"));
  const ctx: StateRecord = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    filter: "none",
    clipped: false,
    shadowColor: "transparent",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    getTransform: () => IDENTITY,
    save: () => {
      stack.push(stateOf());
    },
    restore: () => {
      const previous = stack.pop();
      if (previous === undefined) stray += 1;
      else Object.assign(ctx, previous);
    },
    clip: () => {
      ctx.clipped = true;
    },
  };
  for (const name of PATH_OPS) {
    ctx[name] = () => undefined;
  }
  for (const name of PAINTS) {
    ctx[name] = (...args: unknown[]) => {
      if (options.throwOn === name) throw new Error(`platform refused ${name}`);
      paints.push({ name, args, state: stateOf() });
    };
  }
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    paints,
    open: () => stack.length,
    stray: () => stray,
  };
}

/** A world rect as a literal, for readability in expectations. */
export const RECT: Rect = { x: 10, y: 20, width: 100, height: 50 };

/** The tolerance the float-valued expectations use. */
export const EPS = 1e-9;
