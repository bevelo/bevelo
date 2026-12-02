// The board session hook: one canvas session over one document, with the input, camera and paint
// plumbing a host would otherwise write again in every example.
//
// The hook owns the things every board shares: the document, the renderer, the text editor, the
// session, the listeners for wheel, keys and pointers, and the repaint after a change. It owns no
// copy and no policy. A host passes what is its own: the opening document, the renderer, the shape
// policy, the traits and any tools. Each example then reads the board through the returned session
// and writes to it through the document.
//
// Two layers of change notification, both on purpose:
//
//  - The synchronous layer: `onChange` runs inside each write, before the write returns. A host that
//    must act once per write (an image's bitmap is closed the moment its element goes) does it here.
//  - The batched layer: the repaint and the React update are queued once per microtask. A run of
//    writes in one synchronous block (a reset that deletes and inserts, a connector that follows its
//    endpoint) causes one paint and one React update.
//
// The batch is a microtask, not memoryDocument's `deferred` option, because `deferred` is for a remote
// replica: it would delay the notification past the write, and a dirty rect would then be marked after
// the change it describes. The cost is at most one extra paint per macrotask, accepted.

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import {
  applyCanvasSizing,
  canvasSizing,
  DEFAULT_GESTURE_CONFIG,
  readDevicePixelRatio,
  reduceKey,
  reduceWheel,
  zoomAt,
  zoomPercent,
} from "@bevelo/canvas";
import type { Camera, Rect } from "@bevelo/canvas";
import { boundsOfElements, createCanvasSession, createTextEditor, documentBounds, fitCamera, memoryDocument } from "@bevelo/canvas";
import { attachHistory } from "./history";
import type { History } from "./history";
import type {
  CanvasSessionOptions,
  CanvasChange,
  CanvasDocument,
  CanvasElement,
  CanvasRenderer,
  CanvasSession,
  CanvasTextEditor,
  ConnectorGeometry,
  ConnectorPredicate,
  ElementTraits,
  MemoryDocument,
  SurfaceBox,
  ToolIntent,
  ToolRegistration,
} from "@bevelo/canvas";

/** What a renderer may ask of its host: the document it paints, and the element under edit. */
export interface BoardHost<E extends CanvasElement> {
  readonly document: MemoryDocument<E>;
  /**
   * The document as the session sees it: the gesture in progress applied and connector bounds
   * derived. A renderer that looks up another element (a connector's endpoints) reads this one, so
   * it draws what the engine culls and hits.
   */
  view(): CanvasDocument<E>;
  /** The id of the element whose text is open for editing, or `undefined`. The renderer skips it. */
  editing(): string | undefined;
  /**
   * A connector's route and label box as the session solved them for its bounds, or `undefined`
   * before the session exists or when the connector has no route.
   */
  connectorGeometry(id: string): ConnectorGeometry | undefined;
  /** The camera the engine paints with, for an overlay that sizes screen-constant marks. */
  camera(): Camera;
}

/** What a host passes to {@link useBoardSession}. */
export interface UseBoardSessionOptions<E extends CanvasElement> {
  /** The opening document. Called once, when the hook first renders, and again by `reset`. */
  readonly opening: () => readonly E[];
  /**
   * Builds the renderer, once. It receives the host, so it closes over the document and the edit
   * state, never over React state: the engine calls it outside any render.
   */
  readonly renderer: (host: BoardHost<E>) => CanvasRenderer<E>;
  /** Host policy: a tool's intent becomes the host's element. */
  readonly shape: (intent: ToolIntent, id: string, order: string) => E;
  /** Host policy: the traits of an element. */
  readonly traits?: (element: E) => ElementTraits;
  /** Host policy: which elements are connectors. The session derives their bounds from it. */
  readonly isConnector?: ConnectorPredicate<E>;
  /** The tools to register. Defaults to the ten in `canvasTools`. */
  readonly tools?: readonly ToolRegistration<E>[];
  /** The prefix of every new element's id: `${idPrefix}-${n}`, counted so it never repeats. Defaults to `el`. */
  readonly idPrefix?: string;
  /** The log line before anything happens. Kept as it is. */
  readonly initialLog?: string;
  /** The log line when the canvas has no 2D context. Without one, the log is left as it is. */
  readonly noContextLog?: string;
  /** Synchronous: called inside every document write, before the write returns. */
  readonly onChange?: (change: CanvasChange, document: MemoryDocument<E>) => void;
  /** Called after a pointer event has reached the session, so it can read what the session did. */
  readonly onForward?: (phase: Phase, session: BoardSession<E>) => void;
  /** Session features this board turns on: containment, rotation, snapping and accessibility. */
  /** Record writes for undo and redo (history.ts): Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z on the canvas. */
  readonly history?: boolean;
  readonly features?: Partial<
    Pick<CanvasSessionOptions<E>, "parentField" | "rotation" | "hitTest" | "snap" | "describe" | "announce" | "onPending">
  >;
}

/** The pointer phases the session takes. */
export type Phase = "down" | "move" | "up" | "cancel";

/** The paint counters of the last frame that painted anything. */
export interface Frame {
  readonly rects: number;
  readonly drawn: number;
}

/** What the hook returns: the board's state as of the last render, and the calls a host makes on it. */
export interface BoardSession<E extends CanvasElement> {
  /** Undoes the last step, when the board records history. Returns whether there was one. */
  undo(): boolean;
  /** Redoes the last undone step. */
  redo(): boolean;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly textareaRef: RefObject<HTMLTextAreaElement | null>;
  readonly document: MemoryDocument<E>;
  /** The session's view of the document (see {@link BoardHost.view}). An export renders from it. */
  view(): CanvasDocument<E>;
  /** The renderer the session paints with. An export renders with the same one. */
  readonly renderer: CanvasRenderer<E>;
  readonly tools: readonly string[];
  readonly tool: string;
  readonly zoom: number;
  readonly frame: Frame;
  readonly selectedIds: readonly string[];
  readonly log: string;
  /** Counts the batched repaints. A host reads it to know the document has changed. */
  readonly version: number;
  /** The id of the element under edit, or `undefined`. */
  /** The live canvas session, once the canvas has mounted: for group, arrange and the outline. */
  live(): CanvasSession<E> | undefined;
  editing(): string | undefined;
  setLog(message: string): void;
  pickTool(id: string): void;
  applyCamera(camera: Camera): void;
  zoomBy(factor: number): void;
  /** Back to 100% with the board's origin a margin in from the corner. */
  recentre(): void;
  /** Frames every element, at no more than 100%. False on an empty board. */
  zoomToFit(): boolean;
  /** Frames the selection, at no more than 200%. False with nothing selected. */
  zoomToSelection(): boolean;
  /** The camera as of the last sync. */
  readonly camera: Camera;
  /** Replaces the document with the opening one, and the camera with the default. */
  reset(): void;
  /** Removes every element and repaints the whole window. */
  clear(): void;
  /** Ends the text edit that is open, if any, writing its text. */
  commitEdit(): void;
  /** Marks the whole window dirty. The next `sync` repaints it. */
  invalidate(): void;
  /** Reads what the session did, then paints. Every input path ends here. */
  sync(): void;
  pointer: {
    onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>): void;
    onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>): void;
    onPointerUp(event: ReactPointerEvent<HTMLCanvasElement>): void;
    onPointerCancel(event: ReactPointerEvent<HTMLCanvasElement>): void;
  };
}

/** Whether two id lists hold the same ids in the same order. */
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Whether the canvas can be drawn into. `getContext` throws in jsdom and can return null in a browser. */
function ctxAvailable(canvas: HTMLCanvasElement): boolean {
  try {
    return canvas.getContext("2d") !== null;
  } catch {
    return false;
  }
}

/** The canvas's place on the page, as the session's pointer needs it. */
function surfaceOf(canvas: HTMLCanvasElement): SurfaceBox {
  const box = canvas.getBoundingClientRect();
  return { left: box.left, top: box.top, borderLeft: canvas.clientLeft, borderTop: canvas.clientTop };
}

/** The `Camera` the session starts from: 100%, origin at the corner. */
const DEFAULT_CAMERA: Camera = { scale: 1, offset: { x: 0, y: 0 } };

/** The room a fit leaves round what it frames, in CSS pixels. */
const FIT_PADDING = 48;

/** The camera `recentre` goes to: 100% with the origin a margin in from the corner. */
const HOME_CAMERA: Camera = { scale: 1, offset: { x: 24, y: 24 } };

/**
 * A board session, created once per mounted canvas and destroyed with it.
 *
 * The document and the renderer are made in the first render and kept. The session is made in an
 * effect, and rebuilt on every effect run, so a StrictMode double mount leaves one session alive.
 */
export function useBoardSession<E extends CanvasElement>(options: UseBoardSessionOptions<E>): BoardSession<E> {
  // The options of the latest render. Callbacks read through it, so a subscription made once still
  // calls the host's current code.
  const latest = useRef(options);
  latest.current = options;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sessionRef = useRef<CanvasSession<E> | null>(null);
  /** The counter behind `newId`, so an id never repeats for the document's life. */
  const serial = useRef(0);

  // Made once. The renderer closes over the host, and the host over the document and the editor handle.
  const [core] = useState(() => {
    const document = memoryDocument<E>({ elements: options.opening() });
    const history: History | undefined = options.history === true ? attachHistory(document) : undefined;
    const handle: { editor: CanvasTextEditor | undefined; session: CanvasSession<E> | undefined } = {
      editor: undefined,
      session: undefined,
    };
    const host: BoardHost<E> = {
      document,
      view: () => handle.session?.document ?? document,
      editing: () => handle.editor?.editing(),
      connectorGeometry: (id) => handle.session?.connectorGeometry(id),
      camera: () => handle.session?.engine.camera() ?? DEFAULT_CAMERA,
    };
    return { document, handle, history, renderer: options.renderer(host) };
  });

  const [tools, setTools] = useState<readonly string[]>([]);
  const [tool, setTool] = useState("select");
  const [zoom, setZoom] = useState(100);
  const [camera, setCameraState] = useState<Camera>(DEFAULT_CAMERA);
  const [frame, setFrame] = useState<Frame>({ rects: 0, drawn: 0 });
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [log, setLog] = useState(options.initialLog ?? "");
  const [version, setVersion] = useState(0);

  /** Reads what the session did, then paints. Set-state calls bail out on an unchanged value. */
  const sync = useCallback((): void => {
    const session = sessionRef.current;
    if (session === null) return;
    const now = session.engine.camera();
    setZoom(zoomPercent(now));
    setCameraState((previous) =>
      previous.scale === now.scale && previous.offset.x === now.offset.x && previous.offset.y === now.offset.y ? previous : now,
    );
    setTool(session.tools.current());
    const ids = session.selection.ids();
    setSelectedIds((previous) => (sameIds(previous, ids) ? previous : ids));
    const result = session.engine.paint();
    if (result.rects > 0) {
      setFrame((previous) =>
        previous.rects === result.rects && previous.drawn === result.drawn
          ? previous
          : { rects: result.rects, drawn: result.drawn },
      );
    }
  }, []);

  /** Writes a camera into the engine, moves an open edit with it, then repaints. */
  const applyCamera = useCallback(
    (next: Camera): void => {
      const session = sessionRef.current;
      if (session === null) return;
      session.engine.setCamera(next);
      core.handle.editor?.reposition(next);
      sync();
    },
    [core, sync],
  );

  // One session for the life of the canvas: the engine, the tools and the overlay are made here, over
  // the board's document, and destroyed with the canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    const textarea = textareaRef.current;
    if (canvas === null || textarea === null) return undefined;
    if (!ctxAvailable(canvas)) {
      // jsdom and a browser out of GPU memory both land here: the board mounts, and says why it cannot draw.
      const message = latest.current.noContextLog;
      if (message !== undefined) setLog(message);
      return undefined;
    }
    const { document, handle, renderer } = core;
    const options = latest.current;
    let alive = true;
    let scheduled = false;

    const sizing = (): void => {
      // The backing store follows the CSS box and the device pixel ratio, with the cap core enforces.
      applyCanvasSizing(
        canvas,
        canvasSizing({ width: canvas.clientWidth, height: canvas.clientHeight }, readDevicePixelRatio(window), {
          maxSide: 8192,
        }),
      );
    };
    sizing();

    // The editor lays a textarea over the element under edit. The textarea is the host's, and its
    // container is the stage, which shares the canvas's origin (see canvas.css).
    const editor = createTextEditor<E>({
      document,
      textarea,
      onEnd: () => {
        sessionRef.current?.engine.invalidate();
        sync();
      },
    });
    handle.editor = editor;

    const session = createCanvasSession<E>({
      document,
      renderer,
      canvas,
      newId: () => {
        serial.current += 1;
        return (options.idPrefix ?? "el") + "-" + String(serial.current);
      },
      shape: options.shape,
      ...(options.traits === undefined ? {} : { traits: options.traits }),
      ...(options.isConnector === undefined ? {} : { isConnector: options.isConnector }),
      ...(options.tools === undefined ? {} : { tools: options.tools }),
      ...options.features,
      editor,
    });
    sessionRef.current = session;
    handle.session = session;

    // Synchronous, then batched. The flag is set on the first write of a block and cleared when the
    // microtask runs, so the block's writes share one repaint.
    const schedule = (): void => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (!alive) return;
        setVersion((value) => value + 1);
        sync();
      });
    };
    const unlisten = document.subscribe((change) => {
      latest.current.onChange?.(change, document);
      schedule();
    });

    setTools(session.tools.ids());
    sync();

    const observer = new ResizeObserver(() => {
      if (!alive) return;
      sizing();
      session.engine.invalidate();
      sync();
    });
    observer.observe(canvas);

    return () => {
      alive = false;
      observer.disconnect();
      // The editor goes first: its commit is a document write, and the session should hear it.
      editor.destroy();
      handle.editor = undefined;
      handle.session = undefined;
      unlisten();
      session.destroy();
      sessionRef.current = null;
    };
  }, [core, sync]);

  // Wheel, Ctrl+wheel and the keys. The listeners are native because the wheel must be non-passive to
  // call preventDefault, and the keys must reach the session before anything else does.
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
      // The session owns Escape, the tool shortcuts and Delete. A key it consumed is not the camera's.
      if (session.keyDown(event)) {
        event.preventDefault();
        sync();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === "z" || event.key === "Z" || event.key === "y")) {
        const redo = event.key === "y" || event.shiftKey;
        if (core.history !== undefined && (redo ? core.history.redo() : core.history.undo())) {
          event.preventDefault();
          session.engine.invalidate();
          sync();
          return;
        }
      }
      const change = reduceKey(
        session.engine.camera(),
        { key: event.key, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey },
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

  /** The session as a host reads it at this moment: the tool and the selection, read live. */
  const liveView = (): BoardSession<E> => {
    const session = sessionRef.current;
    if (session === null) return view;
    return { ...view, tool: session.tools.current(), selectedIds: session.selection.ids() };
  };

  /**
   * Forwards one pointer event to the session, then reads back what it did.
   *
   * A move with no button held is hover, and no tool in the default set uses it, so it is not
   * forwarded. Capture starts on press and ends on release or cancel, so a drag that leaves the canvas
   * still reports its moves.
   */
  const forward = (phase: Phase, event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const session = sessionRef.current;
    if (session === null) return;
    if (phase === "move" && event.buttons === 0) return;
    const canvas = event.currentTarget;
    if (phase === "down") canvas.setPointerCapture(event.pointerId);
    session.pointer(phase, event, surfaceOf(canvas));
    if ((phase === "up" || phase === "cancel") && canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    latest.current.onForward?.(phase, liveView());
    sync();
  };

  /** Moves the camera to frame a box the session reads, inside the gesture config's zoom range. */
  const fitTo = (bounds: (session: CanvasSession<E>) => Rect | undefined, maxScale: number): boolean => {
    const session = sessionRef.current;
    const canvas = canvasRef.current;
    if (session === null || canvas === null) return false;
    const next = fitCamera(
      bounds(session),
      { width: canvas.clientWidth, height: canvas.clientHeight },
      { padding: FIT_PADDING, minScale: DEFAULT_GESTURE_CONFIG.minScale, maxScale },
    );
    if (next === undefined) return false;
    applyCamera(next);
    return true;
  };

  /** Removes every element. The selection is pruned by the session as the removes arrive. */
  const clearDocument = (): void => {
    for (const id of core.document.ids()) core.document.delete(id);
  };

  const view: BoardSession<E> = {
    canvasRef,
    textareaRef,
    document: core.document,
    renderer: core.renderer,
    tools,
    tool,
    zoom,
    frame,
    selectedIds,
    log,
    version,
    view: () => core.handle.session?.document ?? core.document,
    live: () => core.handle.session,
    undo: () => {
      const done = core.history?.undo() ?? false;
      if (done) sessionRef.current?.engine.invalidate();
      return done;
    },
    redo: () => {
      const done = core.history?.redo() ?? false;
      if (done) sessionRef.current?.engine.invalidate();
      return done;
    },
    editing: () => core.handle.editor?.editing(),
    setLog,
    pickTool: (id) => {
      sessionRef.current?.tools.use(id);
      sync();
    },
    applyCamera,
    zoomBy: (factor) => {
      const session = sessionRef.current;
      const canvas = canvasRef.current;
      if (session === null || canvas === null) return;
      const camera = session.engine.camera();
      applyCamera(zoomAt(camera, camera.scale * factor, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }));
    },
    recentre: () => applyCamera(HOME_CAMERA),
    camera,
    zoomToFit: () => fitTo((session) => documentBounds(session.document), 1),
    zoomToSelection: () =>
      fitTo(
        (session) =>
          boundsOfElements(
            session.selection
              .ids()
              .map((id) => session.document.get(id))
              .filter((element): element is E => element !== undefined),
          ),
        2,
      ),
    reset: () => {
      if (sessionRef.current === null) return;
      clearDocument();
      for (const element of latest.current.opening()) core.document.insert(element);
      core.history?.clear();
      applyCamera(DEFAULT_CAMERA);
    },
    clear: () => {
      const session = sessionRef.current;
      if (session === null) return;
      clearDocument();
      // A full repaint, because the selection outline is not an element and no element's bounds cover it.
      session.engine.invalidate();
      sync();
    },
    commitEdit: () => {
      core.handle.editor?.commit();
    },
    invalidate: () => {
      sessionRef.current?.engine.invalidate();
    },
    sync,
    pointer: {
      onPointerDown: (event) => forward("down", event),
      onPointerMove: (event) => forward("move", event),
      onPointerUp: (event) => forward("up", event),
      onPointerCancel: (event) => forward("cancel", event),
    },
  };

  return view;
}
