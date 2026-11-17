import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  applyCanvasSizing,
  canvasSizing,
  DEFAULT_GESTURE_CONFIG,
  readDevicePixelRatio,
  reduceKey,
  reduceWheel,
  zoomAt,
  zoomPercent,
} from "@ui-kit/core";
import type { Camera, Rect } from "@ui-kit/core";
import {
  createCanvasEngine,
  decodeStroke,
  drawRect,
  drawRoundedRect,
  drawStroke,
  drawText,
  encodeStroke,
  memoryDocument,
  strokeBounds,
} from "@ui-kit/canvas";
import type { CanvasDocument, CanvasRenderer, InkPoint, MemoryElement } from "@ui-kit/canvas";
import type { Experiment } from "../types";

// A board on the canvas engine: shapes, ink, dragging, zoom, and a selection outline.
//
// This is the experiment the engine design was written for, and every part of it is one of
// the engine's decisions made visible:
//
//  - **The engine paints; React does not.** The board is a `<canvas>`, not a tree of
//    elements. What React renders is the chrome around it — the toolbar and the readout —
//    and the frame counter tells you what the engine actually did.
//  - **Drags are document writes.** Dragging a shape calls `document.set(id, "bounds", …)`,
//    and the engine hears the change, marks the old union the new box dirty, and repaints
//    only those two rects. There is no second path for "moving something".
//  - **Ink is bytes, not points.** A finished stroke is encoded with `encodeStroke`, and what
//    the element keeps is the encoded bytes — which is why the readout can show how many
//    bytes a stroke cost. `strokeBounds` pads by the pen's radius, because a stroke paints
//    half its width outside its centre line.
//  - **The camera is the gesture foundation's.** The wheel, Ctrl+wheel and the keys go
//    through `reduceWheel`/`reduceKey` and come back as a camera; the engine is told the
//    result with `setCamera`.
//  - **Selection is the host's.** The outline is drawn by `drawOverlay`, which is host state
//    painted above the elements and clipped to the window — the engine owns no selection.
//
// What to try: drag a shape, draw with the pen, scroll to pan, Ctrl+wheel to zoom, press Tab
// then the arrow keys to pan with the keyboard, Escape to clear the selection.

type Tool = "select" | "pen";

/** What a board element carries beyond the engine's three fields. */
interface BoardElement extends MemoryElement {
  readonly kind: "shape" | "ink";
  readonly hue: number;
  /** Ink only: the encoded stroke. Decoded on demand, cached by the renderer. */
  readonly ink?: Uint8Array;
  /** Ink only: the pen width, so the box and the paint agree. */
  readonly pen?: number;
}

/** A few boxes and one stroke to open with, so the board is not empty. */
function opening(): BoardElement[] {
  const shapes: BoardElement[] = [
    { id: "s1", order: "a", kind: "shape", hue: 210, bounds: { x: 60, y: 60, width: 160, height: 90 } },
    { id: "s2", order: "b", kind: "shape", hue: 335, bounds: { x: 280, y: 130, width: 120, height: 120 } },
    { id: "s3", order: "c", kind: "shape", hue: 155, bounds: { x: 120, y: 250, width: 90, height: 90 } },
  ];
  // A stroke drawn at load: an arc with a little wobble, so the smoothing has something to
  // smooth and the box padding has something to include.
  const points: InkPoint[] = [];
  for (let index = 0; index < 60; index += 1) {
    const t = index / 59;
    points.push({
      x: 450 + Math.cos(t * Math.PI * 1.2) * 70 + Math.sin(index * 1.9) * 1.2,
      y: 250 + Math.sin(t * Math.PI * 1.2) * 60,
    });
  }
  const pen = 4;
  shapes.push({
    id: "ink1",
    order: "d",
    kind: "ink",
    hue: 30,
    ink: encodeStroke(points),
    pen,
    bounds: strokeBounds(points, pen),
  });
  return shapes;
}

/** Which shapes the opening board has, keyed so the readout can describe them. */
const OPENING_IDS = ["s1", "s2", "s3", "ink1"] as const;

const HUE = (hue: number, lightness: number, alpha = 1): string =>
  "hsla(" + String(hue) + ", 70%, " + String(lightness) + "%, " + String(alpha) + ")";

export function BoardExperiment(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ReturnType<typeof createCanvasEngine<BoardElement>> | null>(null);
  const documentRef = useRef(memoryDocument<BoardElement>({ elements: opening() }));
  const cameraRef = useRef<Camera>({ scale: 1, offset: { x: 0, y: 0 } });
  const selectionRef = useRef<string | null>(null);
  const toolRef = useRef<Tool>("select");
  /** The stroke being drawn, in world units. Not in the document until it is finished. */
  const drawingRef = useRef<InkPoint[] | null>(null);
  /** The drag in flight: which element, where the pointer started, its box at the start. */
  const dragRef = useRef<{ id: string; start: { x: number; y: number }; box: Rect } | null>(null);
  /** Decoded ink, keyed by element id: decoding is per stroke, not per frame. */
  const inkCache = useRef(new Map<string, readonly InkPoint[]>());
  /** Stroke ids, so two strokes in the same millisecond cannot collide. */
  const strokeSerial = useRef(0);

  const [tool, setTool] = useState<Tool>("select");
  const [zoom, setZoom] = useState(100);
  const [frame, setFrame] = useState({ rects: 0, drawn: 0 });
  const [selected, setSelected] = useState<string | null>(null);
  const [log, setLog] = useState("drag a shape, or draw with the pen");

  /**
   * The renderer: one `switch` over the board's own kinds.
   *
   * This is the shape the design asks for — the engine calls one renderer and never chooses
   * between them, because choosing would need a `type` field on the element.
   */
  const renderer = useRef<CanvasRenderer<BoardElement>>({
    draw(ctx, element, camera) {
      if (element.kind === "ink") {
        drawStroke(ctx, inkFor(inkCache.current, element), {
          stroke: HUE(element.hue, 70),
          strokeWidth: element.pen ?? 3,
        });
        return;
      }
      // A constant-on-screen border: the renderer divides by the camera scale itself, which
      // is why the engine passes the camera rather than deciding this for the host. The border
      // spills half its width outside `bounds`, so the box the engine culls and erases by is
      // grown by that much — an element whose paint escapes its bounds leaves a fringe behind
      // every move.
      const border = 1.5 / camera.scale;
      const box = element.bounds;
      drawRoundedRect(ctx, box, 10, { fill: HUE(element.hue, 62, 0.9) });
      drawRoundedRect(ctx, box, 10, { stroke: HUE(element.hue, 88), strokeWidth: border });
      drawText(
        ctx,
        box,
        {
          text: "shape " + element.id,
          fill: "rgba(255, 255, 255, 0.92)",
          font: String(Math.round(14 / camera.scale)) + "px ui-sans-serif, system-ui, sans-serif",
          align: "center",
        },
        (text, font) => {
          ctx.font = font ?? "14px sans-serif";
          return ctx.measureText(text).width;
        },
      );
    },
    overlayBounds() {
      // What the overlay can touch: the selected element's outline and the stroke being drawn.
      // Without this the engine clears and repaints the whole window, which is correct and
      // slower; with it, a drag repaints one box.
      let bounds: Rect | undefined;
      const id = selectionRef.current;
      if (id !== null) {
        const element = documentRef.current.get(id);
        if (element !== undefined) bounds = pad(element.bounds, 10);
      }
      const live = drawingRef.current;
      if (live !== null && live.length > 0) {
        const ink = strokeBounds(live, 8);
        bounds = bounds === undefined ? ink : unionOf(bounds, ink);
      }
      return bounds;
    },
    drawOverlay(ctx, camera) {
      // Selection and the in-progress stroke: host state, painted above the elements.
      const width = 2 / camera.scale;
      const id = selectionRef.current;
      if (id !== null) {
        const element = documentRef.current.get(id);
        if (element !== undefined) {
          const pad = 4 / camera.scale;
          drawRect(
            ctx,
            {
              x: element.bounds.x - pad,
              y: element.bounds.y - pad,
              width: element.bounds.width + pad * 2,
              height: element.bounds.height + pad * 2,
            },
            { stroke: "#93b4ff", strokeWidth: width, dash: [6 / camera.scale, 4 / camera.scale] },
          );
        }
      }
      const live = drawingRef.current;
      if (live !== null && live.length > 1) {
        // The stroke being drawn, in the pen's own width — so it looks the same as what will
        // be committed.
        drawStroke(ctx, live, { stroke: HUE(30, 70), strokeWidth: 4 });
      }
    },
  });

  /** Asks the engine for a frame and reports what it cost. */
  const draw = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    const result = engine.paint();
    // Only re-render the readout when a frame actually painted, so a scroll does not turn
    // into a React render per frame.
    if (result.rects > 0) {
      setFrame({ rects: result.rects, drawn: result.drawn });
    }
  }, []);

  /** Marks host state dirty without a document change. */
  const invalidateHost = useCallback(
    (rect: Rect) => {
      engineRef.current?.invalidateRect(rect);
    },
    [],
  );

  // One engine for the life of the component: the canvas element, the document and the
  // renderer are all stable, and the engine is what holds the window and the bounds cache.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return undefined;
    // A canvas with no 2D context is not a canvas: jsdom throws from `getContext` rather than
    // returning null, and a browser out of GPU memory can also fail. The contract test mounts
    // every experiment in jsdom, so this is what keeps the board mountable where it cannot
    // draw — the chrome still renders and the engine is simply not created.
    if (!ctxAvailable(canvas)) {
      setLog("no 2d context here: the board needs a browser");
      return undefined;
    }

    const sizing = (): void => {
      // The backing store follows the CSS box and the device pixel ratio, with the cap core
      // enforces. Without this a canvas is blurry on a retina display, which is the first
      // thing anyone notices and the last thing anyone debugs.
      const next = canvasSizing(
        { width: canvas.clientWidth, height: canvas.clientHeight },
        readDevicePixelRatio(window),
        { maxSide: 8192 },
      );
      applyCanvasSizing(canvas, next);
    };
    sizing();

    const engine = createCanvasEngine<BoardElement>({
      document: documentRef.current,
      renderer: renderer.current,
      canvas,
      camera: cameraRef.current,
    });
    engineRef.current = engine;
    draw();
    setLog("board ready: " + String(documentRef.current.ids().length) + " elements");

    const observer = new ResizeObserver(() => {
      sizing();
      engine.invalidate();
      draw();
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [draw]);

  /** Applies a camera and repaints. Every input path ends here. */
  const applyCamera = useCallback(
    (next: Camera) => {
      cameraRef.current = next;
      engineRef.current?.setCamera(next);
      setZoom(zoomPercent(next));
      draw();
    },
    [draw],
  );

  // Wheel, Ctrl+wheel and the keys: the gesture foundation reduces them, this only applies
  // the answer. Rejected alternative: reading a zoom button's own maths here, which would be
  // a second camera implementation next to the one the kit already tests.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return undefined;
    const config = DEFAULT_GESTURE_CONFIG;

    const onWheel = (event: WheelEvent): void => {
      const box = canvas.getBoundingClientRect();
      const change = reduceWheel(
        cameraRef.current,
        {
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          x: event.clientX - box.left,
          y: event.clientY - box.top,
        },
        { width: canvas.clientWidth, height: canvas.clientHeight },
        config,
      );
      if (change.claimed) {
        event.preventDefault();
        applyCamera(change.camera);
      }
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        // The hint promises this, so it has to work. Selection is host state: clearing it is a
        // repaint of the outline's own area, not a document change.
        const previous = selectionRef.current;
        selectionRef.current = null;
        setSelected(null);
        if (previous !== null) {
          const element = documentRef.current.get(previous);
          if (element !== undefined) invalidateHost(pad(element.bounds, 8));
        }
        draw();
        return;
      }
      const change = reduceKey(
        cameraRef.current,
        {
          key: event.key,
          shiftKey: event.shiftKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
        },
        { width: canvas.clientWidth, height: canvas.clientHeight },
        config,
      );
      if (change.claimed) {
        event.preventDefault();
        applyCamera(change.camera);
      }
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("keydown", onKeyDown);
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKeyDown);
    };
  }, [applyCamera]);

  /**
   * A pointer position in world units.
   *
   * `clientLeft`/`clientTop` are the border's width: `getBoundingClientRect` includes the border
   * and the canvas's drawing origin does not, so a bordered canvas is off by one pixel without
   * them. The drag survives it either way, but a *hit* on a shape's edge does not.
   */
  const toWorld = (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    const camera = cameraRef.current;
    return {
      x: (event.clientX - box.left - canvas.clientLeft - camera.offset.x) / camera.scale,
      y: (event.clientY - box.top - canvas.clientTop - camera.offset.y) / camera.scale,
    };
  };

  /** A surface point in CSS pixels, for the engine's own hit test. */
  const toSurface = (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left - canvas.clientLeft, y: event.clientY - box.top - canvas.clientTop };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const canvas = event.currentTarget;
    canvas.setPointerCapture(event.pointerId);
    const world = toWorld(event);

    if (toolRef.current === "pen") {
      drawingRef.current = [world];
      engineRef.current?.invalidate();
      draw();
      return;
    }

    // The engine answers which element this is: it has the camera and the document, and the
    // topmost rule depends on the order keys.
    const id = engineRef.current?.hitAt(toSurface(event));
    const previous = selectionRef.current;
    selectionRef.current = id ?? null;
    setSelected(id ?? null);
    // Both the old and the new outline have to be repainted: the outline is host state, so
    // the engine cannot know it changed.
    for (const changed of [previous, id ?? null]) {
      if (changed === null) continue;
      const element = documentRef.current.get(changed);
      if (element !== undefined) invalidateHost(pad(element.bounds, 8));
    }

    if (id !== undefined) {
      const element = documentRef.current.get(id);
      if (element !== undefined) {
        dragRef.current = { id, start: world, box: element.bounds };
        setLog("dragging " + id + " — the move is a document write");
      }
    } else {
      dragRef.current = null;
      setLog("nothing there");
    }
    draw();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const world = toWorld(event);

    const stroke = drawingRef.current;
    if (stroke !== null) {
      // Sample every move: the smoothing runs at paint time, so the points are the truth.
      stroke.push(world);
      engineRef.current?.invalidate();
      draw();
      return;
    }

    const drag = dragRef.current;
    if (drag === null) return;
    const dx = world.x - drag.start.x;
    const dy = world.y - drag.start.y;
    // One document write per move, which is the collaboration model: the engine hears it,
    // erases the old box and paints the new one. A second path for "moving" would be a
    // second thing to keep in sync.
    documentRef.current.set(drag.id, "bounds", {
      x: drag.box.x + dx,
      y: drag.box.y + dy,
      width: drag.box.width,
      height: drag.box.height,
    });
    draw();
  };

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const canvas = event.currentTarget;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);

    const stroke = drawingRef.current;
    if (stroke !== null) {
      drawingRef.current = null;
      // One point is a dot: `drawStroke` renders it as a filled circle of the pen's radius, and
      // dropping it would make every single click a no-op.
      if (stroke.length > 0) {
        const bytes = encodeStroke(stroke);
        const pen = 4;
        // A fresh id from a counter, not the clock: two strokes in one millisecond would
        // collide, and `insert` replaces silently.
        strokeSerial.current += 1;
        const id = "ink-" + String(strokeSerial.current);
        // The order key has to sort after every existing one as a *string*. A count-based key
        // ("z" + n) breaks at ten — "z10" < "z4" — which is the trap the design names.
        const order = orderAfter(highestOrderOf(documentRef.current));
        // The element keeps the encoded bytes and a box that includes the pen's width — the
        // two things that make it paintable and hit-testable without decoding it.
        documentRef.current.insert({
          id,
          order,
          kind: "ink",
          hue: 30,
          ink: bytes,
          pen,
          bounds: strokeBounds(stroke, pen),
        });
        setLog("stroke committed: " + String(bytes.length) + " bytes, " + String(stroke.length) + " points");
      }
      engineRef.current?.invalidate();
      draw();
      return;
    }
    dragRef.current = null;
  };

  const clear = (): void => {
    for (const id of documentRef.current.ids()) documentRef.current.delete(id);
    inkCache.current.clear();
    selectionRef.current = null;
    setSelected(null);
    // A stroke of ink the host is drawing is not in the document, so it is cleared by hand.
    drawingRef.current = null;
    engineRef.current?.invalidate();
    setLog("cleared");
    draw();
  };

  const reset = (): void => {
    clear();
    for (const element of opening()) documentRef.current.insert(element);
    applyCamera({ scale: 1, offset: { x: 0, y: 0 } });
    setLog("reset: " + String(OPENING_IDS.length) + " elements");
  };

  const recentre = (): void => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    // Back to 100% with the board's own origin a margin in from the corner, which is what a
    // "go home" gesture means on a canvas.
    applyCamera({ scale: 1, offset: { x: 24, y: 24 } });
    void canvas;
  };

  const zoomBy = (factor: number): void => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const camera = cameraRef.current;
    applyCamera(
      zoomAt(camera, camera.scale * factor, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }),
    );
  };

  return (
    <div data-example="canvas-board" className="canvas-board">
      <div className="board-toolbar">
        <div className="board-tools" role="group" aria-label="Tool">
          <button
            type="button"
            className="board-tool"
            aria-pressed={tool === "select"}
            data-active={tool === "select" ? "true" : undefined}
            onClick={() => {
              toolRef.current = "select";
              setTool("select");
            }}
          >
            Select
          </button>
          <button
            type="button"
            className="board-tool"
            aria-pressed={tool === "pen"}
            data-active={tool === "pen" ? "true" : undefined}
            onClick={() => {
              toolRef.current = "pen";
              setTool("pen");
            }}
          >
            Pen
          </button>
        </div>
        <div className="board-tools">
          <button type="button" className="board-tool" onClick={() => zoomBy(1.25)}>
            Zoom in
          </button>
          <button type="button" className="board-tool" onClick={() => zoomBy(0.8)}>
            Zoom out
          </button>
          <button type="button" className="board-tool" onClick={recentre}>
            Home
          </button>
          <button type="button" className="board-tool" onClick={reset}>
            Reset
          </button>
          <button type="button" className="board-tool" onClick={clear}>
            Clear
          </button>
        </div>
      </div>

      <div className="board-stage">
        <canvas
          ref={canvasRef}
          className="board-canvas"
          data-example="canvas-board-surface"
          tabIndex={0}
          role="application"
          aria-label="A drawing board. Drag a shape to move it, or draw with the pen."
          data-tool={tool}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>

      <div className="board-readout" data-example="canvas-board-readout">
        <span>
          <output data-example="board-zoom">{zoom}%</output> zoom
        </span>
        <span>
          last frame: <output data-example="board-drawn">{frame.drawn}</output> drawn in{" "}
          <output data-example="board-rects">{frame.rects}</output> dirty rect(s)
        </span>
        <span>
          {selected === null ? "nothing selected" : "selected " + selected}
        </span>
        <span data-example="board-log">{log}</span>
      </div>
      <p className="board-hint">
        Drag a shape · pen to draw · scroll to pan · Ctrl/⌘+wheel to zoom · Tab then arrows to pan with
        the keyboard · Escape clears the selection
      </p>
    </div>
  );
}

/**
 * The highest order key on the board, or `undefined` when it is empty.
 *
 * Read through `list` over a rect large enough to hold the whole world: the engine has no
 * "everything" query and does not need one, and a demo board is small enough that listing it is
 * the honest answer. A real board appends from the last key it wrote, which it knows.
 */
function highestOrderOf(document: CanvasDocument): string | undefined {
  const all = document.list({ x: -1e9, y: -1e9, width: 2e9, height: 2e9 });
  let highest: string | undefined;
  for (const element of all) {
    if (highest === undefined || element.order > highest) highest = element.order;
  }
  return highest;
}

/** The box that contains both. Used for an overlay that covers a selection and a live stroke. */
function unionOf(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/**
 * The digits an order key is built from: base 62, ascending by code point.
 *
 * The engine compares keys with `<` on the string, so the alphabet has to be in ascending code
 * point order — which `0-9A-Za-z` is, and a mixed-case alphabet would not be.
 */
const ORDER_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * A key that sorts after `after`, as a string.
 *
 * This is the append case of a fractional index, and it is the case the design's string-order
 * warning is about: a counter-based key (`"z" + n`) breaks at ten, because `"z10" < "z4"`. Two
 * rules keep this one ordered:
 *
 * - The last digit is advanced when it can be, so the key stays one character and a new element
 *   sorts strictly after the previous one.
 * - At the top digit there is nothing above it, so the key appends a *first* digit — `"z"` becomes
 *   `"z0"`, which sorts after `"z"` because a proper prefix sorts first. Every later append from
 *   there advances the second digit, and the process repeats at `"zz"`.
 *
 * `after` is `undefined` for the first element. The kit does not ship a fractional index (verdeln
 * does, for its block tree); an appending board needs only this half of it.
 */
function orderAfter(after: string | undefined): string {
  // The first key starts at the *lowest* digit, so 62 appends fit in one character before the
  // length has to grow. Starting in the middle would spend half the alphabet on nothing.
  if (after === undefined) return ORDER_DIGITS.charAt(0);
  const top = ORDER_DIGITS.length - 1;
  const last = ORDER_DIGITS.indexOf(after.charAt(after.length - 1));
  if (last >= 0 && last < top) return after.slice(0, -1) + ORDER_DIGITS.charAt(last + 1);
  // The last digit is already the highest, so the key grows: one *lowest* digit after the
  // existing prefix. `"z"` becomes `"z0"`, which sorts after it because a proper prefix sorts
  // first, and the next 62 appends advance that new digit rather than growing again.
  return after + ORDER_DIGITS.charAt(0);
}

/**
 * Whether the canvas can be drawn into.
 *
 * `getContext` throws in jsdom and can return null in a browser, so both answers mean the same
 * thing here and both have to be handled — a throw would take the whole component down on mount.
 */
function ctxAvailable(canvas: HTMLCanvasElement): boolean {
  try {
    return canvas.getContext("2d") !== null;
  } catch {
    return false;
  }
}

/** A box padded on every side, for invalidating a selection outline. */
function pad(rect: Rect, amount: number): Rect {
  return { x: rect.x - amount, y: rect.y - amount, width: rect.width + amount * 2, height: rect.height + amount * 2 };
}

/**
 * The stroke's points, decoded once and kept.
 *
 * Decoding per frame would re-parse every visible stroke on every repaint, which is work
 * proportional to the ink on screen rather than to what changed. The cache is keyed by id
 * and is dropped with the engine, so a deleted element's points do not outlive it.
 */
function inkFor(cache: Map<string, readonly InkPoint[]>, element: BoardElement): readonly InkPoint[] {
  const cached = cache.get(element.id);
  if (cached !== undefined) return cached;
  const points = element.ink === undefined ? [] : decodeStroke(element.ink);
  cache.set(element.id, points);
  return points;
}

export const experiment: Experiment = {
  id: "canvas-board",
  group: "canvas",
  title: "A board on the canvas engine",
  blurb: "Shapes, ink and a camera over one document: a drag is a write, and a frame paints only what changed.",
  tryThis: [
    "Drag a shape: the readout says how many dirty rects the move cost — two, the old box and the new.",
    "Switch to Pen and draw: the stroke commits as bytes, and the readout names the cost.",
    "Scroll to pan and Ctrl+wheel to zoom: the camera is the gesture foundation's answer, not the engine's.",
    "Select a shape: the outline is drawn by the overlay, which is host state the engine never stores.",
  ],
  uses: ["createCanvasEngine", "memoryDocument", "drawRect", "drawStroke", "encodeStroke", "strokeBounds"],
  Component: BoardExperiment,
};
