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
import type { Camera, Point, Rect } from "@ui-kit/core";
import {
  createCanvasSession,
  decodeStroke,
  drawEllipse,
  drawLine,
  drawRect,
  drawStroke,
  drawText,
  encodeStroke,
  memoryDocument,
  placedGeometry,
  strokeBounds,
} from "@ui-kit/canvas";
import type {
  CanvasRenderer,
  CanvasSession,
  InkPoint,
  MemoryDocument,
  MemoryElement,
  SurfaceBox,
  ToolIntent,
} from "@ui-kit/canvas";
import type { Experiment } from "../types";

// A board on the canvas engine, driven by the session's tool registry.
//
// The session is the tool layer. It owns the selection, the registry of tools and the overlay that
// paints the selection outline and each tool's preview. This file is the host, and a host does four
// things, each of them visible below:
//
//  - **It supplies two policies.** `newId` names an element a tool creates, and `shape` turns a
//    tool's intent into this board's element. The session checks that the element carries the id,
//    the order and the bounds it was given, and does everything else itself.
//  - **It paints.** `renderer.draw` is one `switch` over the board's own kinds. It has no overlay:
//    the outline and the in-progress preview belong to the session and to the active tool.
//  - **It forwards input.** The listeners are attached here, because the host knows which element
//    has focus. Each event goes to `session.pointer` or `session.keyDown`, and the host then reads
//    back what the session did: the camera, the active tool, the selection.
//  - **It draws the chrome.** The toolbar is the registry: one button per tool, pressed on the active
//    one. The readout is the engine's frame counter.
//
// Tools hold their own gesture state. A drag remembers where each element started, a stroke keeps its
// points and a marquee its corners, and a tool's `cancel` drops them. The host keeps none of that.
//
// What to try: click the board, then press R and drag for a rectangle, or drag a shape, draw with the
// pen, Escape to cancel a gesture or clear the selection, scroll to pan, Ctrl+wheel to zoom.

/** The kinds this board's elements come in. The engine never reads this; only the renderer does. */
type BoardKind = "rect" | "ellipse" | "line" | "ink" | "text";

/**
 * What a board element carries beyond the engine's three fields.
 *
 * One record for every kind keeps the document a plain map of fields. The optional fields are the
 * ones a kind needs and the others do not, so a reader can see at a glance what each kind stores.
 */
interface BoardElement extends MemoryElement {
  readonly kind: BoardKind;
  readonly hue: number;
  /** Stroked kinds: the stroke width. A rect or ellipse is drawn in `bounds` inset by half of it. */
  readonly strokeWidth?: number;
  /** Line only: the two ends, in world units. */
  readonly from?: Point;
  readonly to?: Point;
  /** Ink only: the encoded stroke. Decoded on demand and cached by the host. */
  readonly ink?: Uint8Array;
  /** A label painted in the middle of `bounds`. */
  readonly text?: string;
}

/** The hue a new element of each kind gets: fixed, so a new shape reads as the tool that made it. */
const KIND_HUE: Readonly<Record<BoardKind, number>> = { rect: 210, ellipse: 335, line: 30, ink: 30, text: 0 };

/** The words each registered tool wears. The registry knows the ids; the words are the host's. */
const TOOL_LABELS: Readonly<Record<string, string>> = {
  select: "Select",
  pen: "Pen",
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  pan: "Pan",
  eraser: "Eraser",
  text: "Text",
};

/** A few shapes and one stroke to open with, so the board is not empty. */
function opening(): BoardElement[] {
  const elements: BoardElement[] = [
    openingRect("s1", "a", 210, { x: 60, y: 60, width: 160, height: 90 }),
    openingRect("s2", "b", 335, { x: 280, y: 130, width: 120, height: 120 }),
    openingRect("s3", "c", 155, { x: 120, y: 250, width: 90, height: 90 }),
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
  elements.push({
    id: "ink1",
    order: "d",
    kind: "ink",
    hue: KIND_HUE.ink,
    strokeWidth: pen,
    ink: encodeStroke(points),
    bounds: strokeBounds(points, pen),
  });
  return elements;
}

/** A rectangle the way the rect tool makes one: the box given, the bounds grown by half its stroke. */
function openingRect(id: string, order: string, hue: number, box: Rect): BoardElement {
  return { id, order, kind: "rect", hue, strokeWidth: 2, text: "shape " + id, bounds: outset(box, 1) };
}

/**
 * The host's `shape` policy: a tool's intent becomes this board's element.
 *
 * Each branch copies the intent's bounds unchanged. The session compares them field for field and
 * throws if they differ, because the engine culls and dirties by exactly those bounds.
 */
function shapeFor(intent: ToolIntent, id: string, order: string): BoardElement {
  switch (intent.kind) {
    case "rect":
    case "ellipse":
      return { id, order, kind: intent.kind, hue: KIND_HUE[intent.kind], strokeWidth: intent.strokeWidth, bounds: intent.bounds };
    case "line":
      return {
        id,
        order,
        kind: "line",
        hue: KIND_HUE.line,
        strokeWidth: intent.strokeWidth,
        from: intent.from,
        to: intent.to,
        bounds: intent.bounds,
      };
    case "ink":
      // The element keeps the encoded bytes, which is what makes a stroke cheap to store and to send.
      return {
        id,
        order,
        kind: "ink",
        hue: KIND_HUE.ink,
        strokeWidth: intent.strokeWidth,
        ink: encodeStroke(intent.points),
        bounds: intent.bounds,
      };
    case "text":
      return { id, order, kind: "text", hue: KIND_HUE.text, text: "Text", bounds: intent.bounds };
  }
}

function colour(hue: number, lightness: number, alpha = 1): string {
  return "hsla(" + String(hue) + ", 70%, " + String(lightness) + "%, " + String(alpha) + ")";
}

export function BoardExperiment(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  /** The session, while the canvas is mounted and can be drawn into. Null otherwise. */
  const sessionRef = useRef<CanvasSession<BoardElement> | null>(null);
  /** The board's elements. Made once: the document is the board's state, and a session is only its tools. */
  const [boardDocument] = useState<MemoryDocument<BoardElement>>(() =>
    memoryDocument<BoardElement>({ elements: opening() }),
  );
  /** Decoded ink, keyed by element id: decoding is per stroke, not per frame. Entries leave on remove. */
  const inkCache = useRef(new Map<string, readonly InkPoint[]>());
  /** The counter behind `newId`, so an id never repeats for the document's life. */
  const serial = useRef(0);

  const [tools, setTools] = useState<readonly string[]>([]);
  const [tool, setTool] = useState<string>("select");
  const [zoom, setZoom] = useState(100);
  const [frame, setFrame] = useState({ rects: 0, drawn: 0 });
  const [selected, setSelected] = useState("");
  const [log, setLog] = useState("drag a shape, or pick a tool and draw");

  /**
   * The renderer: one `switch` over the board's own kinds.
   *
   * The engine calls this for every element and never chooses between renderers, because choosing
   * would need a `type` field on the element. The selection outline is not here: the session paints it.
   */
  const renderer = useRef<CanvasRenderer<BoardElement>>({
    draw(ctx, element, camera) {
      const width = element.strokeWidth ?? 2;
      switch (element.kind) {
        case "rect":
          // The engine culls and dirties by `bounds`, which includes half the stroke. The shape is
          // drawn inside that same half, so the paint never spills past what the engine repaints.
          drawRect(ctx, inset(element.bounds, width / 2), {
            fill: colour(element.hue, 62, 0.9),
            stroke: colour(element.hue, 88),
            strokeWidth: width,
          });
          break;
        case "ellipse":
          drawEllipse(ctx, inset(element.bounds, width / 2), {
            fill: colour(element.hue, 62, 0.9),
            stroke: colour(element.hue, 88),
            strokeWidth: width,
          });
          break;
        case "line": {
          // Local consts so the undefined check narrows: the element's fields sit behind an
          // index signature (MemoryElement), and a narrowed property access does not survive
          // being placed into an array the compiler is inferring against `InkPoint[]`.
          const from = element.from;
          const to = element.to;
          // `bounds` is the single source of position: the stored endpoints are translated onto
          // the current box, so a moved line paints where the engine culled it.
          const ends = from !== undefined && to !== undefined ? placedGeometry([from, to], element.bounds, width) : [];
          // The array always holds both ends, but `noUncheckedIndexedAccess` types the
          // destructured elements `T | undefined`, so the guard sits after the destructure.
          const a = ends[0];
          const b = ends[1];
          if (a !== undefined && b !== undefined) {
            drawLine(ctx, a, b, { stroke: colour(element.hue, 70), strokeWidth: width });
          }
          break;
        }
        case "ink":
          if (element.ink !== undefined) {
            const decoded = pointsOf(inkCache.current, element.id, element.ink);
            drawStroke(ctx, placedGeometry(decoded, element.bounds, width), {
              stroke: colour(element.hue, 70),
              strokeWidth: width,
            });
          }
          break;
        case "text":
          // A text element paints only its label, below.
          break;
      }
      if (element.text !== undefined) drawLabel(ctx, element.bounds, element.text, camera.scale);
    },
  });

  /**
   * Reads back what the session did, then paints.
   *
   * Every input path ends here. The readout is set only when a frame actually painted, and the
   * setters bail out on an unchanged value, so a scroll does not turn into a React render per frame.
   */
  const sync = useCallback(() => {
    const session = sessionRef.current;
    if (session === null) return;
    setZoom(zoomPercent(session.engine.camera()));
    setTool(session.tools.current());
    setSelected(session.selection.ids().join(", "));
    const result = session.engine.paint();
    if (result.rects > 0) setFrame({ rects: result.rects, drawn: result.drawn });
  }, []);

  // One session for the life of the canvas: the engine, the tools and the overlay are all made here,
  // over the board's document, and destroyed with the canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return undefined;
    // A canvas with no 2D context is not a canvas: jsdom throws from `getContext` rather than
    // returning null, and a browser out of GPU memory can also fail. The contract test mounts
    // every experiment in jsdom, so this keeps the board mountable where it cannot draw.
    if (!ctxAvailable(canvas)) {
      setLog("no 2d context here: the board needs a browser");
      return undefined;
    }

    const sizing = (): void => {
      // The backing store follows the CSS box and the device pixel ratio, with the cap core
      // enforces. Without this a canvas is blurry on a retina display.
      const next = canvasSizing(
        { width: canvas.clientWidth, height: canvas.clientHeight },
        readDevicePixelRatio(window),
        { maxSide: 8192 },
      );
      applyCanvasSizing(canvas, next);
    };
    sizing();

    const session = createCanvasSession<BoardElement>({
      document: boardDocument,
      renderer: renderer.current,
      canvas,
      // Host policy: a fresh id per created element, counted so it never repeats.
      newId: () => {
        serial.current += 1;
        return "el-" + String(serial.current);
      },
      // Host policy: the intent becomes this board's element. The order key is left to the session,
      // which picks the one after the last element on the board.
      shape: shapeFor,
    });
    sessionRef.current = session;
    setTools(session.tools.ids());

    // The host's own reaction to document changes: the ink cache follows removes, and a committed
    // stroke is reported in the readout. A stroke is reported on its add, not on the pointer-up,
    // so the message names what the document actually received.
    const unlisten = boardDocument.subscribe((change) => {
      if (change.kind === "remove") {
        for (const id of change.ids) inkCache.current.delete(id);
        return;
      }
      if (change.kind !== "add") return;
      for (const id of change.ids) {
        const element = boardDocument.get(id);
        if (element?.kind !== "ink" || element.ink === undefined) continue;
        const points = pointsOf(inkCache.current, id, element.ink).length;
        setLog("stroke committed: " + String(element.ink.length) + " bytes, " + String(points) + " points");
      }
    });

    sync();
    setLog("board ready: " + String(boardDocument.ids().length) + " elements");

    const observer = new ResizeObserver(() => {
      sizing();
      session.engine.invalidate();
      sync();
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      unlisten();
      session.destroy();
      sessionRef.current = null;
      inkCache.current.clear();
    };
  }, [boardDocument, renderer, sync]);

  /**
   * Applies a camera the host computed, then repaints. Wheel, keys and the zoom buttons all end here.
   *
   * The camera belongs to the engine, so this writes it there and reads it back in `sync`. A pan
   * made by the Pan tool goes through the same engine, which is why the readout never has to guess.
   */
  const applyCamera = useCallback(
    (next: Camera) => {
      sessionRef.current?.engine.setCamera(next);
      sync();
    },
    [sync],
  );

  // Wheel, Ctrl+wheel and the keys. The listeners are native because the wheel must be non-passive
  // to call preventDefault, and the keys must reach the session before anything else does.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return undefined;
    const config = DEFAULT_GESTURE_CONFIG;

    const onWheel = (event: WheelEvent): void => {
      const session = sessionRef.current;
      if (session === null) return;
      const box = canvas.getBoundingClientRect();
      const change = reduceWheel(
        session.engine.camera(),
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
      const session = sessionRef.current;
      if (session === null) return;
      // The session owns Escape, the tool shortcuts and Delete. A key it consumed is not the
      // camera's, so the camera only sees what the session let through (the arrows and the zoom keys).
      if (session.keyDown(event)) {
        event.preventDefault();
        sync();
        return;
      }
      const change = reduceKey(
        session.engine.camera(),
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
  }, [applyCamera, sync]);

  /**
   * Forwards one pointer event to the session, then reads back what it did.
   *
   * The host chooses which events reach the session. A move with no button held is hover, and no
   * tool in the default set uses it, so it is not forwarded. Capture starts on press and ends on
   * release or cancel, so a drag that leaves the canvas still reports its moves.
   */
  const forward = (phase: "down" | "move" | "up" | "cancel", event: React.PointerEvent<HTMLCanvasElement>): void => {
    const session = sessionRef.current;
    if (session === null) return;
    if (phase === "move" && event.buttons === 0) return;
    const canvas = event.currentTarget;
    if (phase === "down") canvas.setPointerCapture(event.pointerId);
    session.pointer(phase, event, surfaceOf(canvas));
    if (phase === "down" && session.tools.current() === "select") {
      // A press on an element selects it and drags; a press on empty space sweeps a marquee.
      const ids = session.selection.ids();
      setLog(
        ids.length > 0
          ? "dragging " + ids.join(", ") + " — the move is a document write"
          : "nothing there: sweeping a marquee",
      );
    }
    if ((phase === "up" || phase === "cancel") && canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    sync();
  };

  /** Switches the active tool through the registry, which cancels the old tool's gesture first. */
  const pickTool = (id: string): void => {
    sessionRef.current?.tools.use(id);
    sync();
  };

  /** Removes every element and clears the overlay. A full repaint, because the selection outline is not an element. */
  const empty = (): void => {
    for (const id of boardDocument.ids()) boardDocument.delete(id);
    sessionRef.current?.engine.invalidate();
  };

  const clear = (): void => {
    empty();
    setLog("cleared");
    sync();
  };

  const reset = (): void => {
    empty();
    for (const element of opening()) boardDocument.insert(element);
    applyCamera({ scale: 1, offset: { x: 0, y: 0 } });
    setLog("reset: " + String(boardDocument.ids().length) + " elements");
  };

  const recentre = (): void => {
    // Back to 100% with the board's own origin a margin in from the corner: what a "go home" means.
    applyCamera({ scale: 1, offset: { x: 24, y: 24 } });
  };

  const zoomBy = (factor: number): void => {
    const session = sessionRef.current;
    const canvas = canvasRef.current;
    if (session === null || canvas === null) return;
    const camera = session.engine.camera();
    applyCamera(
      zoomAt(camera, camera.scale * factor, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }),
    );
  };

  return (
    <div data-example="canvas-board" className="canvas-board">
      <div className="board-toolbar">
        <div className="board-tools" role="group" aria-label="Tool">
          {tools.map((id) => (
            <button
              key={id}
              type="button"
              className="board-tool"
              aria-pressed={tool === id}
              data-active={tool === id ? "true" : undefined}
              onClick={() => pickTool(id)}
            >
              {TOOL_LABELS[id] ?? id}
            </button>
          ))}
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
          aria-label="A drawing board. Choose a tool, then drag or draw on the board."
          data-tool={tool}
          onPointerDown={(event) => forward("down", event)}
          onPointerMove={(event) => forward("move", event)}
          onPointerUp={(event) => forward("up", event)}
          onPointerCancel={(event) => forward("cancel", event)}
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
        <span>{selected === "" ? "nothing selected" : "selected " + selected}</span>
        <span data-example="board-log">{log}</span>
      </div>
      <p className="board-hint">
        Click the board, then V select · P pen · R rectangle · O ellipse · L line · H pan · E eraser · T text
        · Escape cancels or clears · Delete removes the selection · scroll to pan · Ctrl/⌘+wheel to zoom
      </p>
    </div>
  );
}

/** The canvas's place on the page, as the session's pointer needs it. */
function surfaceOf(canvas: HTMLCanvasElement): SurfaceBox {
  const box = canvas.getBoundingClientRect();
  return { left: box.left, top: box.top, borderLeft: canvas.clientLeft, borderTop: canvas.clientTop };
}

/**
 * The points of a stroke, decoded once per element and kept.
 *
 * Decoding per frame would re-parse every visible stroke on every repaint, which is work
 * proportional to the ink on screen rather than to what changed.
 */
function pointsOf(cache: Map<string, readonly InkPoint[]>, id: string, bytes: Uint8Array): readonly InkPoint[] {
  const cached = cache.get(id);
  if (cached !== undefined) return cached;
  const points = decodeStroke(bytes);
  cache.set(id, points);
  return points;
}

/** A label centred in a box, at a constant size on screen: the font is divided by the camera scale. */
function drawLabel(ctx: CanvasRenderingContext2D, rect: Rect, text: string, scale: number): void {
  drawText(
    ctx,
    rect,
    {
      text,
      fill: "rgba(255, 255, 255, 0.92)",
      font: String(Math.round(14 / scale)) + "px ui-sans-serif, system-ui, sans-serif",
      align: "center",
    },
    (value, font) => {
      ctx.font = font ?? "14px sans-serif";
      return ctx.measureText(value).width;
    },
  );
}

/**
 * Whether the canvas can be drawn into.
 *
 * `getContext` throws in jsdom and can return null in a browser, so both answers mean the same
 * thing here, and a throw would take the whole component down on mount.
 */
function ctxAvailable(canvas: HTMLCanvasElement): boolean {
  try {
    return canvas.getContext("2d") !== null;
  } catch {
    return false;
  }
}

/** A box grown on every side. */
function outset(rect: Rect, amount: number): Rect {
  return { x: rect.x - amount, y: rect.y - amount, width: rect.width + amount * 2, height: rect.height + amount * 2 };
}

/** A box shrunk on every side. The inverse of {@link outset}. */
function inset(rect: Rect, amount: number): Rect {
  return { x: rect.x + amount, y: rect.y + amount, width: rect.width - amount * 2, height: rect.height - amount * 2 };
}

export const experiment: Experiment = {
  id: "canvas-board",
  group: "canvas",
  title: "A board on the canvas engine",
  blurb: "Shapes, ink and a camera over one document: a drag is a write, and a frame paints only what changed.",
  tryThis: [
    "Drag a shape: the readout says how many dirty rects the move cost — the old box, the new one and the outline.",
    "Click the board, then press R and drag: the preview is the tool's overlay, and the rectangle commits on release.",
    "Switch to Pen and draw: the stroke commits as bytes, and the readout names the cost.",
    "Scroll to pan and Ctrl+wheel to zoom: the camera is the gesture foundation's answer, not the engine's.",
    "Select a shape: the outline is painted by the session's overlay, above the host's renderer.",
  ],
  uses: ["createCanvasSession", "memoryDocument", "drawRect", "drawStroke", "encodeStroke", "strokeBounds"],
  Component: BoardExperiment,
};
