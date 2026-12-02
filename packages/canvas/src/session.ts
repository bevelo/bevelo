// The session: the engine, the tools and the selection, joined into one object a host drives.
//
// A host hands the session its document, its renderer and its canvas, plus two host policies: how
// to make an id, and how to turn a tool's intent into its own element. The session does the rest:
// converts pointer coordinates, dispatches each event to the active tool, keeps the selection, and
// keeps the overlay's painted area in step with what the tools changed.
//
// Three things it deliberately does not do:
//
// - It attaches no DOM listener. The host attaches them to the canvas, because the host knows
//   which element is focused and which pointer events it wants. The session is then testable with
//   no DOM at all, and an unmount cannot leave a listener behind on `window`.
// - It owns no frame loop. The host calls `engine.paint()`. Each event does mark what it changed
//   dirty, so the next `paint` has the work to do.
// - It keeps no history. Selection is session state, and the document is the only thing an undo
//   would have to revert (the design document leaves that to the document layer).
//
// Two things it puts between the tools and the host's document (`session.document` is the result,
// and it is what a host's renderer and export should read):
//
// - A gesture draft (draft.ts). A pointer press begins a gesture and the release commits it: the
//   tools' writes in between are applied to reads at once and written to the host's document once,
//   as the fields that ended different. A cancelled gesture writes nothing.
// - With `isConnector`, derived connectors (connector-derive.ts): a connector's bounds are computed
//   from its endpoints on read and never written.
//
// @experimental — the session is the tool layer's entry point; its options may grow with the tools.

import { screenToWorld } from "./surface";
import type { Camera, Point, Rect } from "./surface";
import { createCanvasEngine } from "./engine";
import type { CanvasEngine } from "./engine";
import { composeRenderer, unionPainted } from "./compose";
import { createToolRegistry, SELECT_TOOL_ID } from "./registry";
import type { CanvasToolRegistry } from "./registry";
import { compareOrder, orderAfter, orderBetween } from "./order";
import { canvasTools } from "./tools";
import type { CanvasKeyEvent, CanvasPointerEvent, ElementTraits, ToolContext, ToolEngine, ToolFactory, ToolIntent, ToolView } from "./tool";
import type { SelectionView } from "./tool";
import type { CanvasDocument, CanvasEditableDocument, CanvasElement, CanvasRenderer } from "./types";
import { connectorHit, labelHit } from "./connector";
import type { ConnectorGeometry, ConnectorPredicate } from "./connector";
import type { CanvasTextEditor } from "./text-edit";
import { createDraftDocument } from "./draft";
import type { DraftFields } from "./draft";
import { deriveConnectors } from "./connector-derive";
import { arrangeOrders } from "./arrange";
import type { ArrangeMode } from "./arrange";
import { createStructure } from "./structure";
import type { CanvasStructure } from "./structure";
import { rotationView } from "./rotation";
import type { CanvasRotation } from "./rotation";
import { SNAP_THRESHOLD_PX } from "./snap";
import { accessibleOutline, readingOrder } from "./a11y";
import { collectClipboard, preparePaste } from "./clipboard";
import { alignBoxes, distributeBoxes } from "./align";
import type { AlignMode, Placement } from "./align";
import type { CanvasClipboard } from "./clipboard";
import type { AccessibleNode } from "./a11y";
import type { SnapView } from "./tool";

/** The DOM pointer fields a session reads. Structural, so a test can pass a plain object. */
export interface PointerLike {
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerId: number;
  readonly button: number;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  /** The DOM `PointerEvent.pressure`, 0..1. Optional: a host without it gets velocity-simulated ink. */
  readonly pressure?: number | undefined;
  /** The DOM `PointerEvent.pointerType`. Optional, as `pressure` is. */
  readonly pointerType?: string | undefined;
  /** The DOM event's `timeStamp`. Optional; without it a double press is never recognised. */
  readonly timeStamp?: number;
}

/** Where the canvas sits on the page: its border box's origin and its border widths. */
export interface SurfaceBox {
  readonly left: number;
  readonly top: number;
  readonly borderLeft: number;
  readonly borderTop: number;
}

/** A tool to register, with the keys that select it. */
export interface ToolRegistration<T extends CanvasElement = CanvasElement> {
  readonly factory: ToolFactory<T>;
  readonly keys?: readonly string[];
}

/** What {@link createCanvasSession} takes. */
export interface CanvasSessionOptions<T extends CanvasElement = CanvasElement> {
  /** The host's document. Must accept inserts and deletes. The session reads and writes it through `session.document`. */
  readonly document: CanvasEditableDocument<T>;
  /** The host's own paint: draw, and optionally drawOverlay / overlayBounds for host state. */
  readonly renderer: CanvasRenderer<T>;
  readonly canvas: HTMLCanvasElement;
  readonly camera?: Camera;
  readonly maxDirtyRects?: number;
  /** Host policy: a fresh id per created element that never repeats for the document's life. */
  readonly newId: () => string;
  /** Host policy: maps an intent to the host's element. Must return the given id and order, with bounds equal to intent.bounds. */
  readonly shape: (intent: ToolIntent, id: string, order: string) => T;
  /** Optional. Chooses the order key for a new element. Defaults to orderAfter(last key in list over the default world rect). */
  readonly nextOrder?: (document: CanvasDocument<T>) => string;
  /** Defaults to canvasTools with its default keys. */
  readonly tools?: readonly ToolRegistration<T>[];
  /**
   * Host policy: the traits of an element. Defaults to every element being linkable and neither
   * locked nor editable. The session forces `linkable` to false for connectors, whatever this says.
   */
  readonly traits?: (element: T) => ElementTraits;
  /**
   * The host's connector predicate. With it the session derives every connector's bounds from its
   * endpoints (connector-derive.ts). Without it no element is a connector, so a connector intent is
   * refused.
   */
  readonly isConnector?: ConnectorPredicate<T>;
  /**
   * The host's text editor. Without one, `beginEdit` refuses and nothing is ever under edit. The
   * session commits it before every pointer press, so a click elsewhere ends an edit.
   */
  readonly editor?: CanvasTextEditor;
  /**
   * Called whenever the fields recorded by the gesture in progress change, and with an empty map
   * when the gesture ends. A collaborative host publishes this on its presence channel so other
   * people see the gesture before it is written.
   */
  readonly onPending?: (pending: ReadonlyMap<string, DraftFields>) => void;
  /**
   * The element field that holds an element's parent id. With it, elements whose traits say
   * `container: "group"` or `"frame"` contain the elements that name them (structure.ts), and
   * `group`, `ungroup` and the frame tool can write membership. Without it nothing is contained.
   */
  readonly parentField?: string;
  /**
   * The host's rotation policy (rotation.ts). With it, a lone selection that can turn gets a rotate
   * handle, and the gesture writes the angle and the turned box. Without it nothing rotates.
   */
  readonly rotation?: CanvasRotation<T>;
  /**
   * A finer hit test inside an element's box, for shapes that do not fill it: a turned rectangle,
   * an ellipse. Called only for points already inside `bounds`. Connectors and groups are decided
   * by the session and never reach it.
   */
  readonly hitTest?: (element: T, world: Point) => boolean;
  /**
   * Alignment snapping while dragging: the dragged box lines up with the edges and centres of the
   * other elements, and guides are drawn. Off by default; `true` uses a 6 px threshold. Alt held
   * during a drag turns it off for that move.
   */
  readonly snap?:
    | boolean
    | {
        readonly thresholdPx?: number;
        /** A grid spacing in world units: dragged and resized edges also snap to it. */
        readonly grid?: number;
        /** Snap equal gaps between neighbours. Defaults to on. */
        readonly spacing?: boolean;
      };
  /** A short label for an element, for announcements and the accessible outline. Defaults to "element". */
  readonly describe?: (element: T) => string;
  /**
   * Called with a short sentence after a selection change, a move by keyboard, a delete, an arrange
   * or a group change. A host puts it in an `aria-live` region.
   */
  readonly announce?: (message: string) => void;
  /**
   * Rewrites references between elements on paste, beyond the parent field and connector endpoints
   * the session already rewrites. Receives the old-to-new id map.
   */
  readonly remap?: (element: T, ids: ReadonlyMap<string, string>) => T;
}

/** A session: the engine and tool registry a host drives, and the event entry points. */
export interface CanvasSession<T extends CanvasElement = CanvasElement> {
  readonly engine: CanvasEngine<T>;
  /**
   * The document as the session sees it: the host's, with the gesture in progress applied and
   * connector bounds derived. A host's renderer and export read this one, so what they draw agrees
   * with what the engine culls and hits.
   */
  readonly document: CanvasEditableDocument<T>;
  readonly tools: CanvasToolRegistry<T>;
  readonly selection: SelectionView;
  /** The id of the element under edit, or `undefined` when no edit is in progress. */
  editing(): string | undefined;
  /**
   * Opens the text editor on an element. False when there is no editor, the element is gone, or it
   * is not editable. An element under edit is locked, so it cannot be dragged while its text is open.
   */
  beginEdit(id: string): boolean;
  /** Converts a DOM-like pointer to world and screen coordinates (subtracting the surface box and its border), then dispatches it to the active tool. */
  pointer(phase: "down" | "move" | "up" | "cancel", event: PointerLike, surface: SurfaceBox): void;
  /**
   * Dispatch order: Escape, then the active tool's onKeyDown, then tool shortcuts when no ctrl/meta/alt is held, then Delete/Backspace deletes the selection. Returns true when consumed.
   *
   * "Consumed" means the key changed something: a cancelled gesture, a cleared selection, a tool that took the key, a tool that switched, or a deletion. A key that did nothing returns false, so the host can still handle it.
   */
  keyDown(event: CanvasKeyEvent): boolean;
  /**
   * Moves the selection in z-order: to the front or back, or one place forward or backward past the
   * nearest unselected element. Writes one `order` per element whose place changed. Locked elements
   * stay where they are. Returns whether anything moved.
   *
   * Keys: Ctrl/Cmd+] forward, Ctrl/Cmd+[ backward, with Shift to the front or back.
   */
  arrange(mode: ArrangeMode): boolean;
  /**
   * Groups the selected elements, which must share one parent: creates a group through the host's
   * `shape` (a `group` intent) and writes each member's parent field. Selects the group. Returns
   * false when there is no parent field, fewer than two elements, or the parents differ.
   * Key: Ctrl/Cmd+G.
   */
  group(): boolean;
  /**
   * Dissolves every selected group: its members move to the group's parent and the group is
   * deleted. Selects the former members. Key: Ctrl/Cmd+Shift+G.
   */
  ungroup(): boolean;
  /** Groups and frames, as the session reads them. */
  readonly structure: CanvasStructure;
  /**
   * The route, label box and bounds a connector is drawn and hit by, as the derived view solved them.
   * A renderer draws from this so its pixels and the engine's box come from one solve. `undefined`
   * without `isConnector`, for a non-connector, or for a connector with no route.
   */
  connectorGeometry(id: string): ConnectorGeometry | undefined;
  /**
   * The document as a labelled tree in reading order (a11y.ts), for a host to render as a visually
   * hidden list or tree beside the canvas.
   */
  outline(): AccessibleNode[];
  /** The selection as a clipboard payload (clipboard.ts), or `undefined` with nothing selected. */
  copy(): CanvasClipboard<T> | undefined;
  /** Copies the selection, then deletes it. */
  cut(): CanvasClipboard<T> | undefined;
  /**
   * Inserts a payload with fresh ids above everything and selects it. Placed at `at` (the copied
   * box's centre goes there) or, by default, offset from where it was copied: each paste of the same
   * payload steps a little further. Returns the new root ids.
   */
  paste(payload: CanvasClipboard<T>, options?: { readonly at?: Point }): readonly string[];
  /** Copies and pastes the selection in one step. Key: Ctrl/Cmd+D. */
  duplicate(): readonly string[];
  /** Aligns the selected elements (align.ts). A container moves with its members. Returns whether anything moved. */
  align(mode: AlignMode): boolean;
  /** Spaces three or more selected elements evenly along an axis. Returns whether anything moved. */
  distribute(axis: "x" | "y"): boolean;
  /** Releases the engine. Terminal. The session attaches no listeners of its own, so there are none to remove. */
  destroy(): void;
}

/** The world window the default order reads its last key over: the window canvas-board used. */
const WORLD: Rect = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };

/** The traits an element has when the host gives no policy: linkable, not locked, not editable. */
const DEFAULT_TRAITS: ElementTraits = { locked: false, editable: false, linkable: true };

/** Whether two boxes are the same numbers, field for field. The shape check uses exact equality. */
function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/**
 * Creates a session over a document and a canvas.
 *
 * Throws when the tool list does not register `select`, because `select` is the fallback every
 * other tool returns to, and a session without it has no state it can always be in.
 */
export function createCanvasSession<T extends CanvasElement>(options: CanvasSessionOptions<T>): CanvasSession<T> {
  const { canvas, newId, shape } = options;
  const draft = createDraftDocument<T>({
    document: options.document,
    ...(options.onPending === undefined ? {} : { onPending: options.onPending }),
  });
  const derived =
    options.isConnector === undefined
      ? undefined
      : deriveConnectors<T>({
          document: draft.document,
          isConnector: options.isConnector,
          // A group or a frame is not in the way: the elements inside it are.
          isObstacle: (element) => options.traits?.(element)?.container === undefined,
        });
  const structured = createStructure<T>({
    document: derived?.document ?? draft.document,
    parentField: options.parentField,
    containerOf: (element) => options.traits?.(element)?.container,
  });
  const structure = structured.structure;
  const rotation =
    options.rotation === undefined
      ? undefined
      : rotationView<T>(
          options.rotation,
          (element) => options.isConnector?.(element) === true || structure.containerOf(element.id) !== undefined,
        );
  const document: CanvasEditableDocument<T> = structured.document;
  const snap: SnapView | undefined =
    options.snap === undefined || options.snap === false
      ? undefined
      : {
          thresholdPx: options.snap === true ? SNAP_THRESHOLD_PX : (options.snap.thresholdPx ?? SNAP_THRESHOLD_PX),
          grid: options.snap === true ? undefined : options.snap.grid,
          spacing: options.snap === true ? true : options.snap.spacing !== false,
          targets: (excluded) =>
            document
              .list(WORLD)
              .filter(
                (element) =>
                  !excluded.has(element.id) &&
                  options.isConnector?.(element) !== true &&
                  structure.containerOf(element.id) !== "group",
              )
              .map((element) => element.bounds),
        };
  let destroyed = false;
  // The selected ids in selection order. Stale ids are filtered when read, and pruned on removes.
  let selected: string[] = [];

  const liveSelection = (): string[] => selected.filter((id) => document.has(id));

  const selection: SelectionView = {
    ids: () => liveSelection(),
    has: (id: string) => selected.includes(id) && document.has(id),
  };

  // Prunes on every remove. Reads already filter, so this only keeps the stored list short.
  const unsubscribe = document.subscribe((change) => {
    if (change.kind !== "remove") return;
    selected = liveSelection();
  });

  // The traits a tool sees. `linkable` is derived here, never taken from the host alone: a connector
  // is not an endpoint, so the host's answer is ANDed with "not a connector" under the same predicate
  // the derived-connector view uses.
  const editing = (): string | undefined => options.editor?.editing();

  // An element under edit is locked for as long as its text is open: a drag would move the box the
  // textarea is laid over, and the two would disagree until the edit ended.
  const traitsOf = (element: T): ElementTraits => {
    const host = options.traits?.(element) ?? DEFAULT_TRAITS;
    const connector = options.isConnector?.(element) === true;
    return {
      locked: host.locked || editing() === element.id,
      editable: host.editable,
      linkable: host.linkable && !connector,
      container: host.container,
      resizable: host.resizable !== false && !connector,
    };
  };

  // The overlay is composed over the host's renderer. Its view and active tool are read at paint
  // time, through closures that reach `engine` and `registry` once both exist.
  const overlay = composeRenderer<T>(
    options.renderer,
    (): ToolView<T> => ({ document, camera: engine.camera(), selection, traits: traitsOf, structure, rotation, snap }),
    () => registry.activeTool(),
  );

  // A connector is hit by its line, not by the box it paints in. That box has a margin of stroke widths
  // the line does not cover, and an element behind the margin has to stay reachable. A connector whose
  // endpoints give it no route paints nothing, so it is never hit. Anything else is hit by its box.
  const hitsElement = (element: T, point: Point): boolean => {
    // A group has no area of its own: a press inside its box but on none of its members is empty space.
    if (structure.containerOf(element.id) === "group") return false;
    const isConnector = options.isConnector;
    if (isConnector === undefined || !isConnector(element)) return options.hitTest?.(element, point) ?? true;
    const shape = derived?.geometry(element.id);
    if (shape === undefined) return false;
    return connectorHit(shape.route, element.strokeWidth, point) || labelHit(shape.labelBox, point);
  };

  const engine = createCanvasEngine<T>({
    document,
    renderer: overlay.renderer,
    canvas,
    hits: hitsElement,
    ...(options.camera === undefined ? {} : { camera: options.camera }),
    ...(options.maxDirtyRects === undefined ? {} : { maxDirtyRects: options.maxDirtyRects }),
  });

  // The engine's read-side members a tool may use: the five the tool layer's type names.
  // The element under edit is not hit: its box is the textarea's, and a press on it belongs to the
  // textarea, not to a tool. A press on it is therefore empty space to every tool.
  const toolEngine: ToolEngine<T> = {
    hitAt: (point) => {
      const hit = engine.hitAt(point);
      return hit !== undefined && hit === editing() ? undefined : hit;
    },
    hitTargetAt: (point) => {
      const target = engine.hitTargetAt(point);
      return target !== undefined && target.key === editing() ? undefined : target;
    },
    camera: engine.camera,
    setCamera: engine.setCamera,
    invalidateRect: engine.invalidateRect,
  };

  /** The order a new element gets when the host gave no policy: after the last one in the world window. */
  const defaultOrder = (): string => {
    const all = document.list(WORLD);
    return orderAfter(all[all.length - 1]?.order);
  };

  const create = (intent: ToolIntent): string => {
    const id = newId();
    const order = options.nextOrder === undefined ? defaultOrder() : options.nextOrder(document);
    const element = shape(intent, id, order);
    // The host owns the element's shape, but not its place in the tool layer's bookkeeping: the
    // id and order the session chose are the ones the element must carry, and the bounds the tool
    // computed are the ones the engine will cull and dirty by.
    if (element.id !== id || element.order !== order) {
      throw new Error(`createCanvasSession: shape must return the id "${id}" and order "${order}" it was given`);
    }
    if (!sameRect(element.bounds, intent.bounds)) {
      throw new Error(`createCanvasSession: shape returned bounds that differ from the ${intent.kind} intent's bounds`);
    }
    if (intent.kind === "connector") {
      // The predicate decides identity: the element must be one the host's own predicate accepts,
      // and it must carry exactly the connector fields the intent asked for.
      if (options.isConnector === undefined || !options.isConnector(element)) {
        throw new Error("createCanvasSession: a connector intent must return an element that isConnector accepts");
      }
      if (
        element.fromId !== intent.fromId ||
        element.toId !== intent.toId ||
        element.routing !== intent.routing ||
        element.arrow !== intent.arrow ||
        element.strokeWidth !== intent.strokeWidth ||
        element.toAnchor !== intent.toAnchor
      ) {
        throw new Error("createCanvasSession: shape returned connector fields that differ from the connector intent's");
      }
    }
    if ((intent.kind === "group" || intent.kind === "frame") && traitsOf(element).container !== intent.kind) {
      throw new Error(`createCanvasSession: a ${intent.kind} intent must return an element whose traits say container: "${intent.kind}"`);
    }
    document.insert(element);
    return id;
  };

  /** The selection plus every member of a selected container, parents first, without repeats. */
  const withDescendants = (ids: readonly string[]): string[] => {
    const out = new Set<string>();
    for (const id of ids) {
      out.add(id);
      for (const member of structure.descendantsOf(id)) out.add(member);
    }
    return [...out];
  };

  const group = (): boolean => {
    if (destroyed || options.parentField === undefined) return false;
    const members = liveSelection();
    if (members.length < 2) return false;
    const parent = structure.parentOf(members[0]!);
    if (members.some((id) => structure.parentOf(id) !== parent)) return false;
    const boxes = members.map((id) => document.get(id)?.bounds).filter((box): box is Rect => box !== undefined);
    const bounds = unionPainted(boxes);
    const id = create({ kind: "group", memberIds: members, bounds });
    const field = options.parentField;
    if (parent !== undefined) document.set(id, field, parent);
    for (const member of members) document.set(member, field, id);
    selected = [id];
    say(`Grouped ${plural(members.length)}`);
    return true;
  };

  const ungroup = (): boolean => {
    if (destroyed || options.parentField === undefined) return false;
    const field = options.parentField;
    const groups = liveSelection().filter((id) => structure.containerOf(id) === "group");
    if (groups.length === 0) return false;
    const released: string[] = [];
    for (const id of groups) {
      const parent = structure.parentOf(id);
      for (const member of [...structure.childrenOf(id)]) {
        document.set(member, field, parent);
        released.push(member);
      }
      document.delete(id);
    }
    selected = released.filter((id) => document.has(id));
    say(`Ungrouped ${plural(selected.length)}`);
    return true;
  };

  const select = (ids: readonly string[], mode: "replace" | "toggle"): void => {
    const resolved = ids.filter((id) => document.has(id));
    if (mode === "replace") {
      selected = [...new Set(resolved)];
      return;
    }
    for (const id of resolved) {
      selected = selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id];
    }
  };

  /** Opens the editor on an element, if the host has one and the element can take text. */
  const beginEdit = (id: string): boolean => {
    if (destroyed || options.editor === undefined) return false;
    const element = document.get(id);
    if (element === undefined || !traitsOf(element).editable) return false;
    // One edit at a time: the open one is committed before the new one is placed.
    options.editor.commit();
    if (!options.editor.begin(id, engine.camera())) return false;
    // The host's renderer skips the element while it is open, so its box is repainted now, which
    // erases the pixels it left behind.
    engine.invalidateRect(element.bounds);
    return true;
  };

  /** A fresh context for one moment. Tools may not keep it, so every call builds a new one. */
  const contextFor = (): ToolContext<T> => ({
    document,
    camera: engine.camera(),
    selection,
    traits: traitsOf,
    structure,
    rotation,
    snap,
    engine: toolEngine,
    create,
    select,
    edit: beginEdit,
  });

  /**
   * Re-marks the overlay's area after something changed.
   *
   * The area that was on screen (`painted`) and the area it now covers (`current`) both need
   * repainting: the first to erase it, the second to draw it. A whole-window area on either side
   * is the window.
   */
  const refreshOverlay = (): void => {
    const was = overlay.painted();
    const now = overlay.current();
    if (was === undefined || now === undefined) {
      engine.invalidate();
      return;
    }
    engine.invalidateRect(unionPainted([was, now]));
  };

  // Track the single active pointer owning the current gesture so multi-touch or palm contact cannot hijack it.
  let activePointerId: number | undefined;

  const registry = createToolRegistry<T>({
    context: contextFor,
    onSwitch: () => {
      draft.discard();
      activePointerId = undefined;
    },
    changed: refreshOverlay,
  });

  for (const registration of options.tools ?? canvasTools<T>()) {
    registry.register(registration.factory, registration.keys ?? []);
  }
  if (!registry.ids().includes(SELECT_TOOL_ID)) {
    throw new Error(`createCanvasSession: the tool list must register "${SELECT_TOOL_ID}", the fallback tool`);
  }
  registry.start();

  // The selection when the current press began, for the announcement on release.
  let pressSelection: readonly string[] = [];

  const pointer = (phase: "down" | "move" | "up" | "cancel", event: PointerLike, surface: SurfaceBox): void => {
    if (destroyed) return;
    if (phase === "down") {
      if (activePointerId !== undefined && event.pointerId !== activePointerId) return;
      activePointerId = event.pointerId;
      pressSelection = liveSelection();
      announced = false;
    } else if (activePointerId !== undefined && event.pointerId !== activePointerId) {
      return;
    }
    // A press ends any text edit first. The commit is a write, so it lands before the tool sees the
    // press and before the press can hit anything.
    if (phase === "down") {
      options.editor?.commit();
      draft.begin();
    }
    const screen = {
      x: event.clientX - surface.left - surface.borderLeft,
      y: event.clientY - surface.top - surface.borderTop,
    };
    const detail: CanvasPointerEvent = {
      world: screenToWorld(engine.camera(), screen),
      screen,
      pointerId: event.pointerId,
      button: event.button,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      // Copied only when present, so a host without them hands tools the same event it always did.
      ...(event.pressure === undefined ? {} : { pressure: event.pressure }),
      ...(event.pointerType === undefined ? {} : { pointerType: event.pointerType }),
      ...(event.timeStamp === undefined ? {} : { time: event.timeStamp }),
    };
    const tool = registry.activeTool();
    try {
      if (phase === "down") tool.onPointerDown?.(contextFor(), detail);
      else if (phase === "move") tool.onPointerMove?.(contextFor(), detail);
      else if (phase === "up") tool.onPointerUp?.(contextFor(), detail);
      else tool.cancel?.(contextFor());
    } finally {
      // The release writes the gesture; a cancel drops it. Even a tool that throws may have changed
      // something, so the gesture still ends and the area it touched is repainted.
      if (phase === "up") {
        activePointerId = undefined;
        draft.commit();
      } else if (phase === "cancel") {
        activePointerId = undefined;
        draft.discard();
      }
      if (phase === "up" || phase === "cancel") announceSelection(pressSelection);
      refreshOverlay();
    }
  };

  const describe = (id: string): string => {
    const element = document.get(id);
    return element === undefined ? "element" : (options.describe?.(element) ?? "element");
  };
  // Set when an action has announced itself, so the selection-change announcement does not repeat it.
  let announced = false;
  const say = (message: string): void => {
    announced = true;
    options.announce?.(message);
  };
  const plural = (count: number): string => (count === 1 ? "1 item" : `${count} items`);
  const announceSelection = (before: readonly string[]): void => {
    const after = liveSelection();
    if (announced || (after.length === before.length && after.every((id, index) => id === before[index]))) return;
    if (after.length === 0) options.announce?.("Selection cleared");
    else if (after.length === 1) options.announce?.(`Selected ${describe(after[0]!)}`);
    else options.announce?.(`${plural(after.length)} selected`);
  };

  /** Moves the selection by a world offset with the arrow keys: one write per changed field. */
  const nudge = (dx: number, dy: number): boolean => {
    const moving = new Set<string>();
    for (const id of liveSelection()) {
      for (const member of [id, ...structure.descendantsOf(id)]) {
        const element = document.get(member);
        if (element !== undefined && !traitsOf(element).locked) moving.add(member);
      }
    }
    if (moving.size === 0) return false;
    for (const id of moving) {
      const element = document.get(id);
      if (element === undefined) continue;
      if (dx !== 0) document.set(id, "x", element.bounds.x + dx);
      if (dy !== 0) document.set(id, "y", element.bounds.y + dy);
    }
    const ids = liveSelection();
    say(ids.length === 1 ? `Moved ${describe(ids[0]!)}` : `Moved ${plural(ids.length)}`);
    return true;
  };

  /**
   * Moves the selection to the next or previous element in reading order. At either end it returns
   * false, so the host lets Tab move focus out of the canvas instead of trapping it.
   */
  const step = (backward: boolean): boolean => {
    const reachable = readingOrder(document.list(WORLD).filter((element) => structure.selectionRoot(element.id) === element.id));
    if (reachable.length === 0) return false;
    const current = liveSelection();
    const last = current[current.length - 1];
    const index = last === undefined ? -1 : reachable.findIndex((element) => element.id === last);
    const next = last === undefined ? (backward ? reachable.length - 1 : 0) : index + (backward ? -1 : 1);
    const target = reachable[next];
    if (target === undefined) return false;
    selected = [target.id];
    return true;
  };

  const references = {
    parentField: options.parentField,
    isConnector: options.isConnector === undefined ? undefined : (element: T) => options.isConnector!(element),
    remap: options.remap,
  };
  // How many times each payload has been pasted, so repeated pastes do not stack on one spot.
  const pastes = new WeakMap<object, number>();
  const PASTE_STEP = 16;

  const isDeletable = (id: string): boolean => {
    const element = document.get(id);
    if (element === undefined || traitsOf(element).locked) return false;
    for (const member of structure.descendantsOf(id)) {
      const desc = document.get(member);
      if (desc !== undefined && traitsOf(desc).locked) return false;
    }
    return true;
  };

  const copy = (): CanvasClipboard<T> | undefined => {
    if (destroyed) return undefined;
    return collectClipboard(liveSelection(), document.list(WORLD), (id) => structure.descendantsOf(id), references);
  };

  const remove = (ids: readonly string[]): void => {
    for (const id of withDescendants(ids).reverse()) document.delete(id);
  };

  const cut = (): CanvasClipboard<T> | undefined => {
    const payload = copy();
    if (payload === undefined) return undefined;
    const ids = liveSelection().filter(isDeletable);
    selected = liveSelection().filter((id) => !ids.includes(id));
    remove(ids);
    if (ids.length > 0) say(`Cut ${plural(ids.length)}`);
    return payload;
  };

  const paste = (payload: CanvasClipboard<T>, pasteOptions: { readonly at?: Point } = {}): readonly string[] => {
    if (destroyed || payload.elements.length === 0) return [];
    let dx: number;
    let dy: number;
    if (pasteOptions.at !== undefined) {
      dx = pasteOptions.at.x - (payload.bounds.x + payload.bounds.width / 2);
      dy = pasteOptions.at.y - (payload.bounds.y + payload.bounds.height / 2);
    } else {
      const count = (pastes.get(payload) ?? 0) + 1;
      pastes.set(payload, count);
      dx = PASTE_STEP * count;
      dy = PASTE_STEP * count;
    }
    const stack = document.list(WORLD);
    let last = stack[stack.length - 1]?.order;
    const { elements, roots } = preparePaste(payload, {
      newId,
      orders: (count) =>
        Array.from({ length: count }, () => {
          last = orderAfter(last);
          return last;
        }),
      dx,
      dy,
      references,
    });
    for (const element of elements) document.insert(element);
    selected = roots.filter((id) => document.has(id));
    say(`Pasted ${plural(selected.length)}`);
    return selected;
  };

  const duplicate = (): readonly string[] => {
    const payload = copy();
    return payload === undefined ? [] : paste(payload);
  };

  /** Moves each placed root and its members by the same offset, one write per changed component. */
  const place = (placement: Placement, word: string): boolean => {
    for (const [id, at] of placement) {
      const root = document.get(id);
      if (root === undefined) continue;
      const dx = at.x - root.bounds.x;
      const dy = at.y - root.bounds.y;
      for (const member of [id, ...structure.descendantsOf(id)]) {
        const element = document.get(member);
        if (element === undefined || traitsOf(element).locked || structure.containerOf(member) === "group") continue;
        if (dx !== 0) document.set(member, "x", element.bounds.x + dx);
        if (dy !== 0) document.set(member, "y", element.bounds.y + dy);
      }
    }
    if (placement.size > 0) say(word);
    return placement.size > 0;
  };

  /** The selected roots that can move, with their boxes. A member whose container is also selected moves with it. */
  const movableBoxes = (): Map<string, Rect> => {
    const chosen = new Set(liveSelection());
    const insideChosen = (id: string): boolean => {
      for (let parent = structure.parentOf(id); parent !== undefined; parent = structure.parentOf(parent)) {
        if (chosen.has(parent)) return true;
      }
      return false;
    };
    return new Map(
      [...chosen]
        .filter((id) => !insideChosen(id))
        .map((id) => document.get(id))
        .filter((element): element is T => element !== undefined && !traitsOf(element).locked && options.isConnector?.(element) !== true)
        .map((element) => [element.id, element.bounds]),
    );
  };

  const align = (mode: AlignMode): boolean => (destroyed ? false : place(alignBoxes(movableBoxes(), mode), `Aligned ${mode}`));
  const distribute = (axis: "x" | "y"): boolean =>
    destroyed ? false : place(distributeBoxes(movableBoxes(), axis), axis === "x" ? "Distributed horizontally" : "Distributed vertically");

  const arrange = (mode: ArrangeMode): boolean => {
    if (destroyed) return false;
    const chosen = new Set(
      liveSelection().filter((id) => {
        const element = document.get(id);
        return element !== undefined && !traitsOf(element).locked;
      }),
    );
    if (chosen.size === 0) return false;
    // Z-order is among siblings: elements with the same container. The engine paints by one global
    // key, and a container's members sit just above it, so a container moves with its members and
    // an element moved past a container lands above that container's members.
    const all = document.list(WORLD);
    const orderOf = new Map(all.map((element) => [element.id, element.order]));
    const topOf = (id: string): string => {
      let top = orderOf.get(id)!;
      for (const member of structure.descendantsOf(id)) {
        const key = orderOf.get(member);
        if (key !== undefined && key > top) top = key;
      }
      return top;
    };
    const byParent = new Map<string | undefined, string[]>();
    for (const id of chosen) {
      const parent = structure.parentOf(id);
      byParent.set(parent, [...(byParent.get(parent) ?? []), id]);
    }
    const writes = new Map<string, string>();
    for (const [parent, ids] of byParent) {
      const stack = all
        .filter((element) => structure.parentOf(element.id) === parent)
        .map((element) => ({ id: element.id, order: element.order, top: topOf(element.id) }));
      let bounds = {};
      if (parent !== undefined) {
        const span = new Set([parent, ...structure.descendantsOf(parent)]);
        const top = topOf(parent);
        bounds = { low: orderOf.get(parent), high: all.find((element) => !span.has(element.id) && element.order > top)?.order };
      }
      for (const [id, key] of arrangeOrders(stack, new Set(ids), mode, bounds)) writes.set(id, key);
    }
    // A moved container's members follow it, in their old order, below whatever sits above it.
    for (const [id, key] of [...writes]) {
      const members = structure
        .descendantsOf(id)
        .filter((member) => orderOf.has(member))
        .sort((left, right) => compareOrder({ id: left, order: orderOf.get(left)! }, { id: right, order: orderOf.get(right)! }));
      if (members.length === 0) continue;
      const span = new Set([id, ...members]);
      let above: string | undefined;
      for (const element of all) {
        if (span.has(element.id)) continue;
        const current = writes.get(element.id) ?? element.order;
        if (current > key && (above === undefined || current < above)) above = current;
      }
      let low = key;
      for (const member of members) {
        low = orderBetween(low, above);
        writes.set(member, low);
      }
    }
    for (const [id, key] of writes) document.set(id, "order", key);
    if (writes.size > 0) {
      say({ front: "Brought to front", back: "Sent to back", forward: "Brought forward", backward: "Sent backward" }[mode]);
    }
    return writes.size > 0;
  };

  /** The z-order move a key asks for, or `undefined`. */
  const arrangeKey = (event: CanvasKeyEvent): ArrangeMode | undefined => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return undefined;
    if (event.key === "]" || event.key === "}") return event.shiftKey ? "front" : "forward";
    if (event.key === "[" || event.key === "{") return event.shiftKey ? "back" : "backward";
    return undefined;
  };

  const keyDown = (event: CanvasKeyEvent): boolean => {
    if (destroyed) return false;
    const before = liveSelection();
    announced = false;
    try {
      if (event.key === "Escape") {
        // Escape first: a gesture in progress is cancelled, and only with nothing to cancel does
        // it clear the selection.
        if (registry.activeTool().cancel?.(contextFor())) {
          draft.discard();
          activePointerId = undefined;
          return true;
        }
        if (liveSelection().length === 0) return false;
        selected = [];
        return true;
      }
      if (registry.activeTool().onKeyDown?.(contextFor(), event)) return true;
      const mode = arrangeKey(event);
      if (mode !== undefined) return arrange(mode);
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (event.key === "d" || event.key === "D")) {
        return duplicate().length > 0;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === "g" || event.key === "G")) {
        return event.shiftKey ? ungroup() : group();
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        const shortcut = registry.bound(event.key);
        if (shortcut !== undefined) {
          registry.use(shortcut);
          return true;
        }
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        const ids = liveSelection().filter(isDeletable);
        if (ids.length === 0) return false;
        const label = ids.length === 1 ? describe(ids[0]!) : plural(ids.length);
        const deleted = new Set(ids);
        selected = liveSelection().filter((id) => !deleted.has(id));
        // A container takes its members with it. Members go first, so no member is ever left
        // naming a parent that is gone.
        for (const id of withDescendants(ids).reverse()) document.delete(id);
        say(`Deleted ${label}`);
        return true;
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        const distance = event.shiftKey ? 10 : 1;
        if (event.key === "ArrowLeft") return nudge(-distance, 0);
        if (event.key === "ArrowRight") return nudge(distance, 0);
        if (event.key === "ArrowUp") return nudge(0, -distance);
        if (event.key === "ArrowDown") return nudge(0, distance);
        if (event.key === "Tab") return step(event.shiftKey);
      }
      return false;
    } finally {
      announceSelection(before);
      refreshOverlay();
    }
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    activePointerId = undefined;
    unsubscribe();
    engine.destroy();
    draft.discard();
    structured.destroy();
    derived?.destroy();
    draft.destroy();
    selected = [];
  };

  return {
    engine,
    document,
    tools: {
      register: (factory: ToolFactory<T>, keys?: readonly string[]) => registry.register(factory, keys),
      unregister: (id: string) => registry.unregister(id),
      use: (id: string) => registry.use(id),
      current: () => registry.current(),
      ids: () => registry.ids(),
    },
    selection,
    editing,
    beginEdit,
    pointer,
    keyDown,
    arrange,
    group,
    ungroup,
    structure,
    connectorGeometry: (id: string) => (destroyed ? undefined : derived?.geometry(id)),
    copy,
    cut,
    paste,
    duplicate,
    align,
    distribute,
    outline: () => accessibleOutline(document, structure, (element) => options.describe?.(element) ?? "element"),
    destroy,
  };
}
