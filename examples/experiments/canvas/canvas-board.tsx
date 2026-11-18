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
  connectorRoute,
  createCanvasSession,
  createTextEditor,
  decodeStroke,
  drawConnector,
  drawEllipse,
  drawLine,
  drawRect,
  drawStroke,
  drawText,
  drawTextBlock,
  encodeStroke,
  followConnectors,
  memoryDocument,
  placedGeometry,
  renderToBitmap,
  strokeBounds,
} from "@ui-kit/canvas";
import type {
  CanvasConnectorFields,
  CanvasRenderer,
  CanvasSession,
  CanvasTextEditor,
  ConnectorArrow,
  ConnectorRouting,
  ElementTraits,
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
type BoardKind = "rect" | "ellipse" | "line" | "ink" | "text" | "sticky" | "connector";

/** The colour of a connector's line and arrowheads: neutral, so it reads on the board whatever its endpoints are. */
const CONNECTOR_COLOUR = "rgba(230, 232, 240, 0.9)";

/** The colour of a text element's words, and of the textarea that edits them. */
const TEXT_COLOUR = "rgba(255, 255, 255, 0.92)";

/** The arrowheads the Arrow button cycles through, in order, on the selected connector. */
const ARROW_CYCLE: readonly ConnectorArrow[] = ["end", "both", "start", "none"];

/** The demo's drop shadow, in world units: a sticky's offset 6, blur 8. */
const BOARD_SHADOW = { colour: "rgba(15, 18, 26, 0.4)", offsetX: 6, offsetY: 6, blur: 8 } as const;

/**
 * The painted spill of that shadow, per axis: |offset| + blur. When a shadow is on, the host
 * folds this into the element's `bounds` (outset on switch-on, inset back on switch-off) and
 * insets the drawn geometry by the same amount — so the geometric box never changes size and
 * everything the shadow paints stays covered by `bounds`, which is what cull and dirty read.
 */
// |offset| + blur plus two units: the reviewer measured Chrome painting a 6/8 shadow one unit
// past that formula, so the bounds need a margin or the dirty rect clips a hard edge into the
// shadow's soft falloff.
const SHADOW_SPILL = Math.abs(BOARD_SHADOW.offsetX) + BOARD_SHADOW.blur + 2;

/**
 * The kinds the demo shadow is for: the three whose draw case insets the geometry by the spill
 * and carries the shadow in its style. The other kinds cannot seat the toggle's outset: a line
 * or a stroke paints through `placedGeometry`, which fills whatever box it is handed, so an
 * outset `bounds` would stretch the paint instead of making room for a shadow, and a text
 * element paints only its centred label, which no outset helps. The Shadow button is disabled
 * over these kinds and `toggleShadow` refuses them for the same reason.
 */
const SHADOW_KINDS: ReadonlySet<BoardKind> = new Set<BoardKind>(["rect", "ellipse", "sticky"]);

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
  /** 0–1, from the readout's slider. The renderer passes it straight through as the style's opacity. */
  readonly opacity?: number;
  /** Whether the demo's shadow is on — the shape kinds only (see SHADOW_KINDS). On means `bounds` includes the shadow's spill (see SHADOW_SPILL). */
  readonly shadow?: boolean;
  /** Connector only: the two endpoint ids, the routing and the arrowheads. `bounds` is derived from them by followConnectors. */
  readonly fromId?: string;
  readonly toId?: string;
  readonly routing?: ConnectorRouting;
  readonly arrow?: ConnectorArrow;
}

/**
 * Whether a board element is a connector: the predicate the session and the follower share.
 *
 * The check covers the kind and every field a connector carries, so the type guard holds at runtime
 * as well as in the type. An element that fails it is an endpoint like any other.
 */
function isConnectorElement(element: BoardElement): element is BoardElement & CanvasConnectorFields {
  return (
    element.kind === "connector" &&
    element.fromId !== undefined &&
    element.toId !== undefined &&
    element.routing !== undefined &&
    element.arrow !== undefined &&
    element.strokeWidth !== undefined
  );
}

/**
 * The traits the host gives each element. Only text takes an edit here; sticky notes keep their label.
 *
 * Every other element is linkable. The session forces connectors to not linkable, whatever this says.
 */
function traitsOf(element: BoardElement): ElementTraits {
  return { locked: false, editable: element.kind === "text", linkable: true };
}

/** The hue a new element of each kind gets: fixed, so a new shape reads as the tool that made it. */
const KIND_HUE: Readonly<Record<BoardKind, number>> = {
  rect: 210,
  ellipse: 335,
  line: 30,
  ink: 30,
  text: 0,
  sticky: 50,
  connector: 0,
};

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
  sticky: "Sticky",
  connector: "Connector",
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
      // The text starts empty: the editor opens on it at once, and an edit that ends with no text removes it.
      return { id, order, kind: "text", hue: KIND_HUE.text, text: "", bounds: intent.bounds };
    case "sticky":
      return { id, order, kind: "sticky", hue: KIND_HUE.sticky, text: "Sticky", bounds: intent.bounds };
    case "connector":
      // The session checks the authored fields against the intent, so each one is copied across as it is.
      return {
        id,
        order,
        kind: "connector",
        hue: KIND_HUE.connector,
        fromId: intent.fromId,
        toId: intent.toId,
        routing: intent.routing,
        arrow: intent.arrow,
        strokeWidth: intent.strokeWidth,
        bounds: intent.bounds,
      };
  }
}

/**
 * The route a connector draws along, from its two endpoints as they are now.
 *
 * `undefined` for every case the model leaves undrawn: a missing or connector endpoint, or endpoints
 * that overlap, where the route has no line. followConnectors stores the same route's bounds, so the
 * paint and the box the engine culls by agree.
 */
function routeOf(board: MemoryDocument<BoardElement>, element: BoardElement): readonly Point[] | undefined {
  if (!isConnectorElement(element)) return undefined;
  const from = board.get(element.fromId);
  const to = board.get(element.toId);
  if (from === undefined || to === undefined) return undefined;
  if (isConnectorElement(from) || isConnectorElement(to)) return undefined;
  return connectorRoute(element.routing, from.bounds, to.bounds);
}

function colour(hue: number, lightness: number, alpha = 1): string {
  return "hsla(" + String(hue) + ", 70%, " + String(lightness) + "%, " + String(alpha) + ")";
}

export function BoardExperiment(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  /** The session, while the canvas is mounted and can be drawn into. Null otherwise. */
  const sessionRef = useRef<CanvasSession<BoardElement> | null>(null);
  /** The text editor's textarea, laid over the canvas by the editor while an edit is open. */
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  /** The text editor, while the canvas is mounted. The renderer asks it which element is under edit. */
  const editorRef = useRef<CanvasTextEditor | null>(null);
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
  /** The selected element's opacity, mirrored into the slider. */
  const [opacity, setOpacity] = useState(1);
  /** The exported PNG's data URL, when one has been rendered. */
  const [exported, setExported] = useState<string | null>(null);
  /**
   * The first selected element, when there is one: the controls that target a selection read
   * what they would actually write. `toggleShadow` writes only the first id, so the Shadow
   * button gates on that element's kind (SHADOW_KINDS) rather than on the whole selection.
   */
  const firstSelectedId = selected === "" ? undefined : selected.split(", ")[0];
  const firstSelected = firstSelectedId === undefined ? undefined : boardDocument.get(firstSelectedId);
  /** Whether the shadow toggle applies to the selection: a stroke or a label has no spill to carry. */
  const shadowSupported = firstSelected !== undefined && SHADOW_KINDS.has(firstSelected.kind);
  /** The first selected element when it is a connector: the routing and arrow buttons target it. */
  const selectedConnector = firstSelected !== undefined && isConnectorElement(firstSelected) ? firstSelected : undefined;

  /**
   * The renderer: one `switch` over the board's own kinds.
   *
   * The engine calls this for every element and never chooses between renderers, because choosing
   * would need a `type` field on the element. The selection outline is not here: the session paints it.
   */
  const renderer = useRef<CanvasRenderer<BoardElement>>({
    draw(ctx, element, camera) {
      // The element under edit is painted by the textarea, not here: the editor owns its pixels until the edit ends.
      if (editorRef.current?.editing() === element.id) return;
      const width = element.strokeWidth ?? 2;
      // The shadow rides the style in world units; the bounds that cover it were written when
      // the toggle flipped (SHADOW_SPILL outset), so the inset below grows by the same spill and
      // the geometric box keeps its size. A sticky has no stroke, so it insets by the spill alone.
      const shadow = element.shadow === true ? BOARD_SHADOW : undefined;
      const spill = element.shadow === true ? SHADOW_SPILL : 0;
      const paint = {
        fill: colour(element.hue, 62, 0.9),
        stroke: colour(element.hue, 88),
        strokeWidth: width,
        ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
        ...(shadow === undefined ? {} : { shadow }),
      };
      switch (element.kind) {
        case "rect":
          // The engine culls and dirties by `bounds`, which includes half the stroke (and the
          // shadow's spill when one is on). The shape is drawn inside that same inset, so the
          // paint never spills past what the engine repaints.
          drawRect(ctx, inset(element.bounds, width / 2 + spill), paint);
          break;
        case "ellipse":
          drawEllipse(ctx, inset(element.bounds, width / 2 + spill), paint);
          break;
        case "sticky":
          drawRect(ctx, inset(element.bounds, spill), { ...paint, stroke: null });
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
            drawLine(ctx, a, b, {
              stroke: colour(element.hue, 70),
              strokeWidth: width,
              ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
            });
          }
          break;
        }
        case "ink":
          if (element.ink !== undefined) {
            const decoded = pointsOf(inkCache.current, element.id, element.ink);
            drawStroke(ctx, placedGeometry(decoded, element.bounds, width), {
              stroke: colour(element.hue, 70),
              strokeWidth: width,
              ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
            });
          }
          break;
        case "text":
          // Words run from the box's top-left and wrap inside it, at the same size the textarea uses.
          drawTextBlock(
            ctx,
            element.bounds,
            element.text ?? "",
            { fill: TEXT_COLOUR, ...(element.opacity === undefined ? {} : { opacity: element.opacity }) },
            (value, font) => {
              ctx.font = font ?? "14px sans-serif";
              return ctx.measureText(value).width;
            },
          );
          break;
        case "connector": {
          // The route is recomputed from the endpoints, and followConnectors stores its bounds: the same route.
          const route = routeOf(boardDocument, element);
          if (route !== undefined) {
            drawConnector(ctx, route, element.arrow ?? "none", {
              stroke: CONNECTOR_COLOUR,
              strokeWidth: width,
              ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
            });
          }
          break;
        }
      }
      // A text element is laid out by drawTextBlock above, not centred like a label.
      if (element.kind !== "text" && element.text !== undefined) {
        drawLabel(ctx, element.bounds, element.text, camera.scale, element.opacity);
      }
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
    const ids = session.selection.ids();
    setSelected(ids.join(", "));
    // The slider follows the selection: an unset opacity is the default 1.
    const first = ids[0] === undefined ? undefined : boardDocument.get(ids[0]);
    setOpacity(first?.opacity ?? 1);
    const result = session.engine.paint();
    if (result.rects > 0) setFrame({ rects: result.rects, drawn: result.drawn });
  }, [boardDocument]);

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

    // The text editor lays a textarea over the element under edit. The textarea is the host's, and
    // its container is the stage, which shares the canvas's origin (see canvas.css).
    const textarea = textareaRef.current;
    if (textarea === null) return undefined;
    const editor = createTextEditor<BoardElement>({
      document: boardDocument,
      textarea,
      // The textarea takes the look of the painted text, so the words stay put when the edit opens.
      styleOf: () => ({ colour: TEXT_COLOUR, background: null }),
      // The edit has ended, by commit, cancel or removal: the element is repainted from the document.
      onEnd: () => {
        sessionRef.current?.engine.invalidate();
        sync();
      },
    });
    editorRef.current = editor;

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
      // Host policy: which elements take text, and what counts as a connector. The same predicate
      // goes to followConnectors below, so the session and the follower agree.
      traits: traitsOf,
      isConnector: isConnectorElement,
      editor,
    });
    sessionRef.current = session;
    setTools(session.tools.ids());

    // Connectors follow their endpoints: the bounds are rewritten when an endpoint moves, and a
    // connector whose endpoint is removed is removed with it.
    const stopFollowing = followConnectors<BoardElement>({ document: boardDocument, isConnector: isConnectorElement });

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
      // The editor goes first: its commit is a document write, and the follower and session should hear it.
      editor.destroy();
      editorRef.current = null;
      stopFollowing();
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
      // An open text edit is laid over the element, so it moves with the camera.
      editorRef.current?.reposition(next);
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

  /**
   * Flips the selected element's demo shadow, as two single-field writes.
   *
   * The flag goes first, then the bounds that must carry the shadow's spill — outset on the way
   * up, inset back on the way down. The renderer's inset grows by the same spill, so the
   * geometric box keeps its size across the toggle and everything painted stays inside `bounds`,
   * which is what the engine's cull and dirty rects read.
   *
   * The toggle is for the shape kinds only (SHADOW_KINDS). A line or a stroke paints through
   * `placedGeometry`, which fills whatever box it is handed — outsetting `bounds` for the spill
   * would stretch the stroke by two spills per axis and still paint no shadow — and a text
   * element paints only its centred label, which an outset does nothing for.
   */
  const toggleShadow = (): void => {
    const session = sessionRef.current;
    const id = session?.selection.ids()[0];
    const element = id === undefined ? undefined : boardDocument.get(id);
    if (session === null || id === undefined || element === undefined) {
      setLog("select an element to toggle its shadow");
      return;
    }
    if (!SHADOW_KINDS.has(element.kind)) {
      setLog("the shadow paints on the shape kinds only — a " + element.kind + " has no spill to carry");
      return;
    }
    const on = element.shadow !== true;
    boardDocument.set(id, "shadow", on);
    boardDocument.set(id, "bounds", on ? outset(element.bounds, SHADOW_SPILL) : inset(element.bounds, SHADOW_SPILL));
    setLog("shadow " + (on ? "on" : "off") + " for " + id + " — bounds carry the spill");
    sync();
  };

  /** Writes the selected element's opacity field; the slider reads it back through `sync`. */
  const changeOpacity = (value: number): void => {
    const session = sessionRef.current;
    const id = session?.selection.ids()[0];
    if (session === null || id === undefined) {
      setLog("select an element to change its opacity");
      return;
    }
    boardDocument.set(id, "opacity", value);
    setOpacity(value);
    sync();
  };

  /**
   * Flips the selected connector between straight and elbow routing.
   *
   * The tool never chooses a routing. The host writes the field, and followConnectors sees the change
   * on the connector and recomputes its bounds from the same two endpoints.
   */
  const toggleRouting = (): void => {
    const session = sessionRef.current;
    const id = session?.selection.ids()[0];
    const element = id === undefined ? undefined : boardDocument.get(id);
    if (session === null || id === undefined || element === undefined || !isConnectorElement(element)) {
      setLog("select a connector to change its routing");
      return;
    }
    const routing: ConnectorRouting = element.routing === "straight" ? "elbow" : "straight";
    boardDocument.set(id, "routing", routing);
    setLog("routing " + routing + " for " + id + " — its bounds follow the route");
    sync();
  };

  /** Steps the selected connector's arrowheads through ARROW_CYCLE. The bounds follow in the same way as the routing. */
  const cycleArrow = (): void => {
    const session = sessionRef.current;
    const id = session?.selection.ids()[0];
    const element = id === undefined ? undefined : boardDocument.get(id);
    if (session === null || id === undefined || element === undefined || !isConnectorElement(element)) {
      setLog("select a connector to change its arrowheads");
      return;
    }
    const arrow = ARROW_CYCLE[(ARROW_CYCLE.indexOf(element.arrow) + 1) % ARROW_CYCLE.length] ?? "end";
    boardDocument.set(id, "arrow", arrow);
    setLog("arrow " + arrow + " for " + id);
    sync();
  };

  /**
   * Renders the whole board to a standalone PNG, then hands it to the browser as a download.
   *
   * The preview below the board is the export a reader can see without leaving the page; the
   * anchor click is the part that makes it a file. A data URL needs no object URL and no
   * revoke, and an empty board throws before either runs, so the readout names the failure.
   */
  const exportPng = (): void => {
    try {
      // An open edit is written first, so the bitmap has the text being typed and the element is not missing.
      editorRef.current?.commit();
      const rendered = renderToBitmap({
        document: boardDocument,
        renderer: renderer.current,
        padding: 16,
        background: "#141416",
      });
      setExported(rendered.dataUrl);
      downloadDataUrl(rendered.dataUrl, "canvas-board.png");
      setLog("exported " + String(rendered.width) + "×" + String(rendered.height) + " png of " + String(boardDocument.ids().length) + " elements");
    } catch (error) {
      // An empty board has no bounds to render; the message names it instead of throwing.
      setLog("export failed: " + (error instanceof Error ? error.message : String(error)));
    }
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
          <button
            type="button"
            className="board-tool"
            aria-label="Toggle the selected element's shadow"
            title={shadowSupported ? undefined : "the shadow paints on the shape kinds — a stroke or a label has no spill to carry"}
            disabled={!shadowSupported}
            onClick={toggleShadow}
          >
            Shadow
          </button>
          <button
            type="button"
            className="board-tool"
            title="Elbow or straight routing for the selected connector"
            disabled={selectedConnector === undefined}
            onClick={toggleRouting}
          >
            Route: {selectedConnector?.routing ?? "straight"}
          </button>
          <button
            type="button"
            className="board-tool"
            title="Which ends of the selected connector carry an arrowhead"
            disabled={selectedConnector === undefined}
            onClick={cycleArrow}
          >
            Arrow: {selectedConnector?.arrow ?? "end"}
          </button>
          <label className="board-tool">
            Opacity
            <input
              data-example="board-opacity"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={opacity}
              aria-label="Opacity of the selected element"
              onChange={(event) => changeOpacity(Number(event.target.value))}
            />
          </label>
          <button type="button" className="board-tool" onClick={exportPng}>
            Export PNG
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
        {/* The text editor's textarea. The editor places and shows it; it stays hidden between edits. */}
        <textarea
          ref={textareaRef}
          className="board-text-editor"
          data-example="board-text-editor"
          aria-label="Edit the text of the selected element"
          spellCheck={false}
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
      {exported !== null && (
        <img data-example="board-export" src={exported} alt="The board exported as a PNG bitmap" width={220} />
      )}
      <p className="board-hint">
        Click the board, then V select · P pen · R rectangle · O ellipse · L line · H pan · E eraser · T text
        · S sticky · C connector (drag from one shape to another) · Enter edits a selected text, Ctrl/⌘+Enter
        ends the edit · Escape cancels or clears · Delete removes the selection · a lone selection grows
        corner handles to resize · scroll to pan · Ctrl/⌘+wheel to zoom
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
 * Saves a data URL as a file: an anchor with the download attribute, clicked once.
 *
 * The anchor never has to stay in the document for Chrome's click to carry — but appending it
 * keeps the behaviour the same in the engines that do want a node in the tree, and removing it
 * right after leaves nothing to clean up. A data URL keeps the export self-contained: no object
 * URL to revoke, and nothing that outlives the call.
 */
function downloadDataUrl(dataUrl: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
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
function drawLabel(ctx: CanvasRenderingContext2D, rect: Rect, text: string, scale: number, opacity: number | undefined): void {
  drawText(
    ctx,
    rect,
    {
      text,
      fill: "rgba(255, 255, 255, 0.92)",
      font: String(Math.round(14 / scale)) + "px ui-sans-serif, system-ui, sans-serif",
      align: "center",
      ...(opacity === undefined ? {} : { opacity }),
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
    "Select a single shape: corner handles appear; drag one to resize, and the edges clamp instead of flipping.",
    "Press S or click Sticky to drop a card — it is selected at once, so its handles are already there.",
    "Toggle Shadow on a selected shape: the bounds grow by the shadow's spill so the engine never clips it.",
    "Drag the opacity slider, then Export PNG: the export renders the document, not the selection.",
    "Scroll to pan and Ctrl+wheel to zoom: the camera is the gesture foundation's answer, not the engine's.",
    "Press C and drag from one shape to another: a connector joins them, and dragging an end moves the line with it.",
    "Click Text and then the board: type, then Ctrl/⌘+Enter commits the words; Escape cancels and leaves nothing behind.",
  ],
  uses: [
    "createCanvasSession",
    "memoryDocument",
    "drawRect",
    "drawStroke",
    "encodeStroke",
    "strokeBounds",
    "renderToBitmap",
    "createTextEditor",
    "followConnectors",
    "connectorRoute",
    "drawConnector",
    "drawTextBlock",
  ],
  Component: BoardExperiment,
};
