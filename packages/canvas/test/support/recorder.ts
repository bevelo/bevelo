// Shared test harness for the canvas: a recording 2D context, a fake canvas that hands it out,
// and a session wired to both.
//
// The recording context is the one engine.test.ts uses, extracted so the tool-layer suites can
// reuse it. jsdom has no rasteriser, so a test asserts on the sequence of calls: which rects were
// clipped and cleared, which elements were drawn, what the overlay painted. engine.test.ts keeps
// its own copy and is unchanged; the two must agree, and this file is the one to extend.
//
// Only the members the code under test touches exist. A member used without being recorded here
// fails loudly instead of drawing nothing.

import type { Camera, Rect } from "../../src/surface";
import { createCanvasSession } from "../../src/session";
import type { CanvasSession, CanvasSessionOptions, PointerLike, SurfaceBox, ToolRegistration } from "../../src/session";
import { memoryDocument } from "../../src/memory";
import type { MemoryDocument, MemoryElement } from "../../src/memory";
import type { CanvasDocument, CanvasEditableDocument, CanvasRenderer } from "../../src/types";
import type { ToolIntent } from "../../src/tool";

/** One recorded call: the method name and the arguments it was given. */
export interface Recorded {
  readonly call: string;
  readonly args: readonly unknown[];
}

const CALLS = [
  "save",
  "restore",
  "setTransform",
  "translate",
  "scale",
  "beginPath",
  "rect",
  "clip",
  "clearRect",
  "strokeRect",
  "fillRect",
  "fill",
  "stroke",
  "moveTo",
  "lineTo",
  "ellipse",
  "closePath",
  "arc",
  "setLineDash",
  "closePath",
  "quadraticCurveTo",
  "fillText",
] as const;

/** A 2D context that records calls instead of drawing. Style properties are plain assignments. */
export function recordingContext(): { ctx: CanvasRenderingContext2D; calls: Recorded[] } {
  const calls: Recorded[] = [];
  const ctx: Record<string, unknown> = {
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    // The shadow fields the style setter and the overlay composer write. They start clean, the
    // way a context does, so an overlay layer that forgot to reset them would be visible.
    shadowColor: "transparent",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
    // The transform query, at the identity a fresh context carries. A test that wants the
    // world→bitmap factors the shadow maths reads overrides this property directly.
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  for (const name of CALLS) {
    ctx[name] = (...args: unknown[]): void => {
      calls.push({ call: name, args });
    };
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

/** A canvas element whose 2D context is the recording one. Not attached to the document. */
export function fakeCanvas(surface: { readonly width: number; readonly height: number } = { width: 200, height: 200 }): {
  canvas: HTMLCanvasElement;
  calls: Recorded[];
} {
  const canvas = window.document.createElement("canvas");
  Object.defineProperty(canvas, "clientWidth", { configurable: true, value: surface.width });
  Object.defineProperty(canvas, "clientHeight", { configurable: true, value: surface.height });
  canvas.width = surface.width;
  canvas.height = surface.height;
  const { ctx, calls } = recordingContext();
  canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
  return { canvas, calls };
}

/** The rects the engine clipped and cleared, in order. */
export function paintedRects(calls: readonly Recorded[]): number[][] {
  return calls.filter((entry) => entry.call === "clearRect").map((entry) => entry.args.map((value) => Number(value)));
}

/** The engine's default element shape for a tool intent: the id and order it was given, plus the kind. */
export function shapeOf(intent: ToolIntent, id: string, order: string): MemoryElement {
  return { id, order, bounds: intent.bounds, kind: intent.kind };
}

/** A pointer at a client position, with no modifiers. */
export function pointer(x: number, y: number, options: Partial<PointerLike> = {}): PointerLike {
  return {
    clientX: x,
    clientY: y,
    pointerId: 1,
    button: 0,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...options,
  };
}

/** A surface whose border box starts at the client origin: client and surface coordinates agree. */
export const SURFACE: SurfaceBox = { left: 0, top: 0, borderLeft: 0, borderTop: 0 };

/** Everything a session test needs, built the same way every time. */
export interface SessionHarness {
  readonly session: CanvasSession<MemoryElement>;
  readonly document: MemoryDocument<MemoryElement>;
  readonly canvas: HTMLCanvasElement;
  /** Every recorded canvas call, in order. */
  readonly calls: Recorded[];
  /** The element ids the harness's `newId` handed out, in creation order. */
  readonly created: string[];
  /** The ids the renderer drew, in order. */
  readonly drawn: string[];
}

export interface SessionHarnessOptions {
  readonly elements?: readonly MemoryElement[];
  readonly document?: CanvasEditableDocument<MemoryElement>;
  readonly camera?: Camera;
  readonly tools?: readonly ToolRegistration<MemoryElement>[];
  readonly nextOrder?: (document: CanvasDocument<MemoryElement>) => string;
  readonly shape?: (intent: ToolIntent, id: string, order: string) => MemoryElement;
  readonly renderer?: CanvasRenderer<MemoryElement>;
  /** Any other session options (traits, parentField, rotation, snap, describe, announce…). */
  readonly more?: Partial<CanvasSessionOptions<MemoryElement>>;
}

/**
 * A session over a memory document and a recording canvas, with a counter for ids.
 *
 * The renderer records the ids it draws, so a test can check what painted. The default shape is
 * {@link shapeOf}; a test that wants a broken shape passes its own.
 */
export function sessionHarness(options: SessionHarnessOptions = {}): SessionHarness {
  const document = options.document ?? memoryDocument<MemoryElement>({ elements: options.elements ?? [] });
  const { canvas, calls } = fakeCanvas();
  const created: string[] = [];
  const drawn: string[] = [];
  const renderer: CanvasRenderer<MemoryElement> = options.renderer ?? {
    draw(_ctx, element) {
      drawn.push(element.id);
    },
  };
  const session = createCanvasSession<MemoryElement>({
    document,
    renderer,
    canvas,
    ...(options.camera === undefined ? {} : { camera: options.camera }),
    newId: () => {
      const id = `el-${created.length + 1}`;
      created.push(id);
      return id;
    },
    shape: options.shape ?? shapeOf,
    ...(options.nextOrder === undefined ? {} : { nextOrder: options.nextOrder }),
    ...(options.tools === undefined ? {} : { tools: options.tools }),
    ...options.more,
  });
  return { session, document: document as MemoryDocument<MemoryElement>, canvas, calls, created, drawn };
}

/** Presses at `from`, moves to `to`, and releases there, through the session's pointer entry. */
export function drag(
  session: CanvasSession<MemoryElement>,
  from: readonly [number, number],
  to: readonly [number, number],
  options: Partial<PointerLike> = {},
): void {
  session.pointer("down", pointer(from[0], from[1], options), SURFACE);
  session.pointer("move", pointer(to[0], to[1], options), SURFACE);
  session.pointer("up", pointer(to[0], to[1], options), SURFACE);
}

/** A world rect as a literal, for readability in expectations. */
export function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}
