// Canvas session: engine, tools, selection, gesture draft, derived bounds, and containment.
// @experimental — may change in any minor release.

import { screenToWorld } from "./surface";
import type { Camera, Point, Rect } from "./surface";
import { createCanvasEngine } from "./engine";
import type { CanvasEngine, CanvasPaintOutside } from "./engine";
import type { CanvasTileOptions } from "./tiles";
import type { CanvasRenderBackend } from "./gpu";
import { composeRenderer, resolveSelectionStyle, unionPainted } from "./compose";
import type { CanvasSelectionStyle } from "./compose";
import { createToolRegistry, SELECT_TOOL_ID } from "./registry";
import type { CanvasToolRegistry } from "./registry";
import { compareOrder, orderAfter, orderBetween } from "./order";
import { canvasTools } from "./tools";
import type { CanvasKeyEvent, CanvasPointerEvent, ElementTraits, ToolContext, ToolEngine, ToolFactory, ToolIntent, ToolView } from "./tool";
import type { SelectionView } from "./tool";
import type { CanvasDocument, CanvasEditableDocument, CanvasElement, CanvasRenderer } from "./types";
import { connectorHit, isFreeEnd, labelHit } from "./connector";
import type { ConnectorOutline } from "./outline";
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
import { WORLD, sameRect } from "./geometry";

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
  /** Host editable document. */
  readonly document: CanvasEditableDocument<T>;
  /** Optional 2D paint renderer (`draw`, and optional `drawOverlay` / `overlayBounds`). */
  readonly renderer?: CanvasRenderer<T> | undefined;
  /** Optional GPU (`webgpu` / `webgl2`) or `2d` backend; makes `renderer` optional. */
  readonly backend?: CanvasRenderBackend<T> | undefined;
  /** Optional 2D overlay canvas above a GPU main canvas. */
  readonly overlayCanvas?: HTMLCanvasElement | undefined;
  readonly canvas: HTMLCanvasElement;
  readonly camera?: Camera;
  readonly maxDirtyRects?: number;
  /** Host policy returning a fresh, unique id per created element. */
  readonly newId: () => string;
  /** Host policy mapping an intent to an element with the given `id`, `order`, and `intent.bounds`. */
  readonly shape: (intent: ToolIntent, id: string, order: string) => T;
  /** Optional z-order key generator for new elements. */
  readonly nextOrder?: (document: CanvasDocument<T>) => string;
  /** Defaults to `canvasTools` with default shortcuts. */
  readonly tools?: readonly ToolRegistration<T>[];
  /** Element traits predicate; connectors always force `linkable: false`. */
  readonly traits?: (element: T) => ElementTraits;
  /** Connector predicate enabling derived bounds and obstacle routing. */
  readonly isConnector?: ConnectorPredicate<T>;
  /**
   * The edge connectors meet on an element, when it is not the element's box: a diamond's sides, an
   * ellipse. `undefined` keeps the box. Connector ends, hit testing and bounds all follow it.
   */
  readonly connectorOutline?: (element: T) => ConnectorOutline | undefined;
  /** Optional text editor committed before pointer presses. */
  readonly editor?: CanvasTextEditor;
  /** Gesture-in-progress pending field callback for presence broadcasting. */
  readonly onPending?: (pending: ReadonlyMap<string, DraftFields>) => void;
  /** Element field name storing container parent id. */
  readonly parentField?: string;
  /** Host rotation policy. */
  readonly rotation?: CanvasRotation<T>;
  /** Optional fine hit-test inside element bounds. */
  readonly hitTest?: (element: T, world: Point) => boolean;
  /**
   * Presses just outside an element that select and drag it, such as a frame's title above its
   * box: `hits` is asked for points within `reach` world units of the bounds.
   */
  readonly hitOutside?: { readonly reach: number; readonly hits: (element: T, world: Point) => boolean };
  /** How far elements paint past their bounds, such as a shadow or a title above the box. */
  readonly paintOutside?: CanvasPaintOutside<T> | undefined;
  /** Paints a crowded window through cached tiles; see `CanvasEngineOptions.tiles`. */
  readonly tiles?: CanvasTileOptions | undefined;
  /** Alignment snapping configuration (`true` uses 6 px threshold). */
  readonly snap?:
    | boolean
    | {
        readonly thresholdPx?: number;
        readonly grid?: number;
        readonly spacing?: boolean;
      };
  /** Element label formatter for screen-reader announcements and outline. */
  readonly describe?: (element: T) => string;
  /** `aria-live` announcement callback. */
  readonly announce?: (message: string) => void;
  /** Custom id remapper during clipboard paste. */
  readonly remap?: (element: T, ids: ReadonlyMap<string, string>) => T;
  /** How the selection outline and handles look. */
  readonly selectionStyle?: CanvasSelectionStyle;
}

/** A session: engine, tool registry, selection, and event entry points. */
export interface CanvasSession<T extends CanvasElement = CanvasElement> {
  readonly engine: CanvasEngine<T>;
  readonly document: CanvasEditableDocument<T>;
  readonly tools: CanvasToolRegistry<T>;
  readonly selection: SelectionView;
  editing(): string | undefined;
  beginEdit(id: string): boolean;
  pointer(phase: "down" | "move" | "up" | "cancel", event: PointerLike, surface: SurfaceBox): void;
  keyDown(event: CanvasKeyEvent): boolean;
  arrange(mode: ArrangeMode): boolean;
  group(): boolean;
  ungroup(): boolean;
  readonly structure: CanvasStructure;
  connectorGeometry(id: string): ConnectorGeometry | undefined;
  outline(): AccessibleNode[];
  copy(): CanvasClipboard<T> | undefined;
  cut(): CanvasClipboard<T> | undefined;
  paste(payload: CanvasClipboard<T>, options?: { readonly at?: Point }): readonly string[];
  duplicate(): readonly string[];
  align(mode: AlignMode): boolean;
  distribute(axis: "x" | "y"): boolean;
  destroy(): void;
}

/** The traits an element has when the host gives no policy: linkable, not locked, not editable. */
/** How far from a connector's line a press still lands on it, in CSS px. */
const CONNECTOR_HIT_SLOP_PX = 8;

const DEFAULT_TRAITS: ElementTraits = { locked: false, editable: false, linkable: true };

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
          outline: options.connectorOutline,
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
          targets: (excluded) => {
            const win = engine.window();
            const region =
              win.width > 0 && win.height > 0
                ? {
                    x: win.x - win.width * 0.5,
                    y: win.y - win.height * 0.5,
                    width: win.width * 2,
                    height: win.height * 2,
                  }
                : WORLD;
            return document
              .list(region)
              .filter(
                (element) =>
                  !excluded.has(element.id) &&
                  options.isConnector?.(element) !== true &&
                  structure.containerOf(element.id) !== "group",
              )
              .map((element) => element.bounds);
          },
        };
  let destroyed = false;
  // The selected ids in selection order. Stale ids are filtered when read, and pruned on removes.
  let selected: string[] = [];

  const liveSelection = (): string[] => selected.filter((id) => document.has(id));

  const selection: SelectionView = {
    ids: () => liveSelection(),
    has: (id: string) => selected.includes(id) && document.has(id),
  };

  let topOrder: string | undefined;
  let topOrderId: string | undefined;
  let topOrderReady = false;

  // Prunes on every remove and keeps highest z-order tracked incrementally.
  const unsubscribe = document.subscribe((change) => {
    if (change.kind === "remove") {
      selected = liveSelection();
      if (topOrderReady && topOrderId !== undefined && change.ids.includes(topOrderId)) {
        topOrderReady = false;
      }
      return;
    }
    if (!topOrderReady) return;
    for (const id of change.ids) {
      const element = document.get(id);
      if (element === undefined) continue;
      if (
        topOrder === undefined ||
        element.order > topOrder ||
        (element.order === topOrder && id > (topOrderId ?? ""))
      ) {
        topOrder = element.order;
        topOrderId = id;
      } else if (id === topOrderId && element.order < topOrder) {
        topOrderReady = false;
        break;
      }
    }
  });

  const editing = (): string | undefined => options.editor?.editing();

  const traitsOf = (element: T): ElementTraits => {
    const host = options.traits?.(element) ?? DEFAULT_TRAITS;
    const connector = options.isConnector?.(element) === true;
    return {
      locked: host.locked || editing() === element.id,
      editable: host.editable,
      linkable: host.linkable && !connector,
      container: host.container,
      resizable: host.resizable !== false && !connector,
      handles: host.handles,
      carries:
        options.isConnector !== undefined && options.isConnector(element)
          ? [
              ...(isFreeEnd(element.fromPoint) ? [] : [element.fromId]),
              ...(isFreeEnd(element.toPoint) ? [] : [element.toId]),
            ]
          : host.carries,
      points:
        options.isConnector !== undefined && options.isConnector(element)
          ? [
              ...(isFreeEnd(element.fromPoint) ? ["fromPoint"] : []),
              ...(isFreeEnd(element.toPoint) ? ["toPoint"] : []),
            ]
          : host.points,
      outlined: host.outlined,
    };
  };

  const hostRenderer: CanvasRenderer<T> = options.renderer ?? { draw() {} };
  const selectionStyle = resolveSelectionStyle(options.selectionStyle);
  const overlay = composeRenderer<T>(
    hostRenderer,
    (): ToolView<T> => ({ document, camera: engine.camera(), selection, traits: traitsOf, structure, rotation, snap, selectionStyle }),
    () => registry.activeTool(),
    selectionStyle,
  );

  const hitsElement = (element: T, point: Point): boolean => {
    if (structure.containerOf(element.id) === "group") return false;
    const isConnector = options.isConnector;
    if (isConnector === undefined || !isConnector(element)) return options.hitTest?.(element, point) ?? true;
    const shape = derived?.geometry(element.id);
    if (shape === undefined) return false;
    // A thin line is hard to press, so the slop is a fixed distance on screen, whatever the zoom.
    const slop = CONNECTOR_HIT_SLOP_PX / engine.camera().scale;
    return connectorHit(shape.route, element.strokeWidth, point, slop) || labelHit(shape.labelBox, point);
  };

  const hitOutside = options.hitOutside;
  const engine = createCanvasEngine<T>({
    document,
    renderer: overlay.renderer,
    ...(options.backend === undefined ? {} : { backend: options.backend }),
    ...(options.overlayCanvas === undefined ? {} : { overlayCanvas: options.overlayCanvas }),
    canvas,
    hits: hitsElement,
    ...(hitOutside === undefined
      ? {}
      : {
          hitsOutside: {
            reach: hitOutside.reach,
            hits: (element: T, point: Point) => structure.containerOf(element.id) !== "group" && hitOutside.hits(element, point),
          },
        }),
    ...(options.paintOutside === undefined ? {} : { paintsOutside: options.paintOutside }),
    ...(options.tiles === undefined ? {} : { tiles: options.tiles }),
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

  /** The order a new element gets when the host gave no policy: after the highest stored key. */
  const defaultOrder = (): string => {
    if (!topOrderReady) {
      const all = document.list(WORLD);
      const last = all[all.length - 1];
      topOrder = last?.order;
      topOrderId = last?.id;
      topOrderReady = true;
    }
    return orderAfter(topOrder);
  };

  const create = (intent: ToolIntent): string => {
    const id = newId();
    const order = options.nextOrder === undefined ? defaultOrder() : options.nextOrder(document);
    const element = shape(intent, id, order);
    // The session enforces id/order/bounds/connector invariants so engine culling agrees with host shapes.
    if (element.id !== id || element.order !== order) {
      throw new Error(`createCanvasSession: shape must return the id "${id}" and order "${order}" it was given`);
    }
    if (!sameRect(element.bounds, intent.bounds)) {
      throw new Error(`createCanvasSession: shape returned bounds that differ from the ${intent.kind} intent's bounds`);
    }
    if (intent.kind === "connector") {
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
      for (const member of Array.from(structure.childrenOf(id))) {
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
    engine.invalidateElement(id);
    return true;
  };

  const contextFor = (): ToolContext<T> => ({
    document,
    camera: engine.camera(),
    selection,
    traits: traitsOf,
    structure,
    rotation,
    snap,
    selectionStyle,
    engine: toolEngine,
    create,
    select,
    edit: beginEdit,
  });

  const refreshOverlay = (): void => {
    const was = overlay.painted();
    const now = overlay.current();
    if (was === undefined || now === undefined) {
      engine.invalidate();
      return;
    }
    engine.invalidateRect(unionPainted([was, now]));
  };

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
    for (const [id, key] of Array.from(writes)) {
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
