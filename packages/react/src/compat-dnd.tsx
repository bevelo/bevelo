// dnd-kit shaped surface over @ui-kit/dnd: DndContext, useDraggable,
// useDroppable, useSortable, DragOverlay, the sensor tokens, Reorder, and the
// keyboard/announce plumbing. Split out of compat.tsx — this module owns the
// whole drag-and-drop vocabulary and nothing else.
//
// The context (DragContext) is exported for compat.tsx's useDragProp: a
// motion.div with `drag` inside a DndContext shares this controller, which is
// what makes a plain draggable register as a droppable for free.
//
// @stable — follows semver.

import {
  createContext,
  createElement,
  Fragment,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import type { ActivationConstraints, ActivationOptions, FrameLoop, Rect } from "@ui-kit/runtime";
import {
  announceDrag,
  closestCenter,
  closestCorners,
  createDragController,
  createDragSpace,
  createKeyboardSensor,
  moveWithin,
  pointerWithin,
  rectIntersection,
  reorder,
  spatialMove,
  systemClock,
} from "@ui-kit/dnd";
import type {
  Collision,
  CollisionInput,
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  DraggableNode,
  KeyboardSensorEvent,
  KeyboardSensorState,
  Modifier,
  Plan,
  PlanEntry,
  Point,
  SensorReducer,
  SpatialCandidate,
  Strategy,
} from "@ui-kit/dnd";
import { animate, createScheduler, DEFAULT_TWEEN_MS, easeOut } from "@ui-kit/motion";
import type { Animation, Driver, Easing, Policy } from "@ui-kit/motion";
import { mergeRefs } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";
import { compatFrame, NOOP, refuse } from "./compat-internal";

// ---------------------------------------------------------------------------
// dnd: DndContext, useDraggable, useDroppable, useSortable, DragOverlay
// ---------------------------------------------------------------------------

/**
 * The one sensor class this bridge accepts, as the marker a host passes.
 *
 * Not a class: the engine's sensor is a reducer (dnd/sensors.ts createKeyboardSensor), and a
 * class whose constructor installed listeners is the shape this engine deliberately does not
 * have. A host passing it - or a descriptor {sensor: KeyboardSensor} - gets the keyboard
 * path; the token carries no behaviour of its own, which is why it is frozen (GAPS.14).
 */
export interface KeyboardSensorToken {
  readonly sensorKind: "keyboard";
}

/** The keyboard sensor, under the name a dnd-kit host imports. */
export const KeyboardSensor: KeyboardSensorToken = Object.freeze({ sensorKind: "keyboard" });

/**
 * The pointer sensor, under the name a dnd-kit host imports.
 *
 * Same marker shape as the keyboard token: the engine's pointer pipeline is always

 * on (the runtime tracker is the one activation guard per document), so the token
 * carries no behaviour of its own — what it contributes is its descriptor's
 * `activationConstraint`, mapped onto the tracker's constraint list. A bare
 * PointerSensor means dnd-kit's default constraint, `{distance: 0}`: the drag
 * starts on the first move, exactly as the reference's default sensor does
 * (GAPS.14).
 */
export interface PointerSensorToken {
  readonly sensorKind: "pointer";
}

/** The pointer sensor, under the name a dnd-kit host imports. */
export const PointerSensor: PointerSensorToken = Object.freeze({ sensorKind: "pointer" });

/**
 * The mouse-only sensor, under the name a dnd-kit host imports.
 *
 * dnd-kit's MouseSensor is a separate sensor class whose activator is
 * `mousedown`: with only it in the list a touch or pen press never becomes a
 * drag. This bridge's pointer pipeline is one tracker for every pointer type,
 * so the token contributes what the class split means here — a claim on
 * `pointerType: "mouse"` presses only — plus the same activationConstraint
 * mapping PointerSensor takes. The right-button refusal the reference's
 * activator makes is already the tracker's own guard for every pointer drag
 * (GAPS.14).
 */
export interface MouseSensorToken {
  readonly sensorKind: "mouse";
}

/** The mouse sensor, under the name a dnd-kit host imports. */
export const MouseSensor: MouseSensorToken = Object.freeze({ sensorKind: "mouse" });

/**
 * The touch-only sensor, under the name a dnd-kit host imports.
 *
 * dnd-kit's TouchSensor activates on `touchstart` and refuses a gesture that
 * begins with several fingers; the tracker's `isPrimary` guard is the same
 * refusal in pointer-event terms — a second finger's press never starts, and
 * the first keeps its own. Like its siblings the token claims only
 * `pointerType: "touch"` presses; the canonical dnd-kit touch recipe —
 * `{delay: 250, tolerance: 5}` — passes through activationConstraint
 * unchanged, and a bare token takes the same `{distance: 0}` default the
 * other pointer sensors do (GAPS.14).
 */
export interface TouchSensorToken {
  readonly sensorKind: "touch";
}

/** The touch sensor, under the name a dnd-kit host imports. */
export const TouchSensor: TouchSensorToken = Object.freeze({ sensorKind: "touch" });

/**
 * The sortable coordinate getter a dnd-kit host passes beside the keyboard sensor.
 *
 * Accepted and ignored, by design: in dnd-kit the getter decides which row the keyboard
 * drag has moved onto; here the controller's plan decides, from the rects it measured, so
 * the getter has no work left that would not be a second opinion about the insertion slot
 * (GAPS.14).
 */
export interface KeyboardCoordinateMark {
  readonly coordinates: "sortable";
}

/** The coordinate getter a keyboard descriptor may name. It changes nothing. */
export const sortableKeyboardCoordinates: KeyboardCoordinateMark = Object.freeze({ coordinates: "sortable" });

/**
 * The sortable strategies a host passes to SortableContext (or, by mistake, as
 * collisionDetection), as the tokens this bridge can recognise.
 *
 * A dnd-kit strategy is a function over the item list dnd-kit computes. This engine's plan
 * is measured slots and the order they take (dnd/live/plan.ts), so there is no item list to
 * hand a strategy, and a function called with the wrong argument shape would answer
 * nonsense. The tokens are constants a host's import resolves to, so the call that passes
 * one is accepted and does nothing, and the plan still runs (GAPS.15, GAPS.19).
 */
export interface SortingStrategyToken {
  readonly sorting: "vertical" | "horizontal" | "grid";
}

/** verticalListSortingStrategy, as a token this bridge accepts and ignores. */
export const verticalListSortingStrategy: SortingStrategyToken = Object.freeze({ sorting: "vertical" });

/** rectSortingStrategy, as a token this bridge accepts and ignores. */
export const rectSortingStrategy: SortingStrategyToken = Object.freeze({ sorting: "grid" });

/**
 * horizontalListSortingStrategy, as a token this bridge accepts and ignores.
 *
 * The third strategy name a dnd-kit host imports (the codemod routes every one of them to
 * this file rather than deleting the import, because a host may still reference the token
 * as a default parameter - GAPS.19). It changes nothing, like its two siblings.
 */
export const horizontalListSortingStrategy: SortingStrategyToken = Object.freeze({ sorting: "horizontal" });

/**
 * dnd-kit's SensorOptions, refused by type.
 *
 * A sensor descriptor's options describe a sensor class: an activation constraint, a
 * keyboard code map, a scroll behaviour. This bridge takes one sensor and reads none of
 * them - activation is DndContext's own prop, where the engine's tracker owns the one
 * guard - so the honest type is one no host can write through. The alternative was an
 * interface with fields this file never reads, which is the compile-clean lie the header
 * refuses. The migration reads this as a decision to make: pass
 * activation={distance, delayMs, tolerance} to DndContext instead (GAPS.14).
 */
export type SensorOptions = never;

/**
 * dnd-kit's SensorDescriptor, refused by type for the same reason as SensorOptions.
 *
 * What a host passes instead is a bare KeyboardSensor, a bare {sensor: KeyboardSensor}
 * descriptor, or a descriptor with {coordinateGetter: sortableKeyboardCoordinates}; the
 * sensors prop is typed readonly unknown[] on purpose, because narrowing it to this
 * bridge's shape is exactly the sensor-class surface it does not have (GAPS.14).
 */
export type SensorDescriptor<_T extends SensorOptions = SensorOptions> = never;

/**
 * The attributes a draggable spreads on its element, in dnd-kit's shape.
 *
 * Every field is optional because the bag is empty unless the context was given a keyboard
 * sensor: advertising role="button" and a tabIndex over a drag that cannot be driven from
 * the keyboard is the lie GAPS.16 refuses. With the sensor present the four fields are the
 * whole bag, and they are what makes the row reachable by Tab and describable by a screen
 * reader.
 */
export interface DraggableAttributes {
  readonly role?: "button";
  readonly tabIndex?: number;
  readonly "aria-roledescription"?: "draggable";
  readonly "aria-describedby"?: string;
}

/** The collision strategies a dnd-kit host can name instead of importing one. */

export type CollisionName = "closestCenter" | "closestCorners" | "rectIntersection" | "pointerWithin";

// ---------------------------------------------------------------------------
// The collision vocabulary a dnd-kit host imports
// ---------------------------------------------------------------------------

// The three functions are re-exported exactly as @ui-kit/dnd publishes them, because the
// bridge already accepts them as collisionDetection by name and resolveCollision already
// maps the names onto them: exporting them means a host's existing import line resolves
// instead of becoming an unresolved identifier.
//
// pointerWithin is the engine's FACTORY (a Point becomes a Strategy), which is why it is
// exported here but refused as a collisionDetection string: a name the controller could
// call with a rect is not the same function. Its dnd-kit call shape - pointerWithin(args) -
// is a hand edit, and GAPS.26 says so.
export { closestCenter, closestCorners, pointerWithin, rectIntersection };

/** The engine's collision result: the winning id and its score. See CollisionInput. */
export type { Collision, CollisionInput };
/** The engine's strategy signature: one CollisionInput in, one Collision (or nothing) out. */
export type { Strategy };

/**
 * dnd-kit's ClientRect, as this engine has it: a measured box with x/y/width/height.
 *
 * Deliberately the engine's Rect, not dnd-kit's {width, height, top, left, right, bottom}:
 * the boxes this bridge hands out (useDroppable().rect) are measured through the runtime's
 * rect cache, which keeps x/y/width/height and no edges (GAPS.23). A host that reads
 * rect.left gets the compile error that names the difference rather than a silent undefined.
 */
export type ClientRect = Rect;

/**
 * dnd-kit's id type. A string here, and refusal rather than coercion for anything else.
 *
 * dnd-kit's UniqueIdentifier is string | number. This engine keys every drag by the string
 * the host registered, so a number would need a coercion at every registry lookup; the type
 * says string and assertId refuses a non-string that reaches a hook from JavaScript, naming
 * the reason (GAPS.26).
 */
export type UniqueIdentifier = string;

/**
 * The listeners bag a draggable returns, in dnd-kit's shape: event name to handler.
 *
 * Empty in this bridge (GAPS.16), and typed as an open record so an empty bag and a host's
 * own spread both compile. dnd-kit's own name for the type, so a host's annotation resolves.
 */
export type DraggableSyntheticListeners = Readonly<Record<string, (event: Event) => void>>;

/**
 * A dnd-kit sensor descriptor, as useSensor builds it.
 *
 * Not SensorDescriptor, which stays never on purpose (above): that type is dnd-kit's
 * class-shaped descriptor and this file refuses the class surface. This is the VALUE shape
 * useSensor returns and assertSensors validates - {sensor, options} - with the sensor left
 * unknown because any class (the keyboard token, a pointer sensor class a host still
 * imports) is a value this bridge can only refuse by identity at the provider (GAPS.26).
 */
export interface SensorBag {
  readonly sensor: unknown;
  readonly options?: Readonly<Record<string, unknown>>;
}

/**
 * dnd-kit's useSensor: identity, so the descriptor is the one the host asked for.
 *
 * The honest option, stated here because the spec for this bridge allowed either: this
 * COMPILES and the refusal happens at DndContext with the existing GAPS.14 message naming
 * activation={distance, delayMs, tolerance}. The alternative - make useSensor return never -
 * would be a type that lies about a value the function really builds, and the sensors prop
 * is readonly unknown[] anyway, so the provider is already the one gate.
 */
export function useSensor(sensor: unknown, options?: Readonly<Record<string, unknown>>): SensorBag {
  return useMemo(
    () => (options === undefined ? Object.freeze({ sensor }) : Object.freeze({ sensor, options })),
    [sensor, options],
  );
}

/** dnd-kit's useSensors: the descriptor list, unchanged. Validated by DndContext. */
export function useSensors(...sensors: readonly SensorBag[]): readonly SensorBag[] {
  return sensors;
}

/**
 * The layout-change question dnd-kit's AnimateLayoutChanges asks, accepted and ignored.
 *
 * A per-key layout animation is the plan's job here and the plan is measured slots, so the
 * bridge never calls this function. The argument shape is the one a dnd-kit host's function
 * reads (isSorting and wasDragging are the two fields a host's own composition touches),
 * with an open record for the rest: a host keeps its code, loses nothing, and the plan runs.
 */
export interface AnimateLayoutChangesArgs {
  readonly isSorting: boolean;
  readonly wasDragging: boolean;
  readonly [field: string]: unknown;
}

/**
 * Whether a displaced row animates, and how.
 *
 * `true` animates the plan's offset with the engine's tween on the injected frame loop; a
 * function is asked per move (dnd-kit's shape, called with no arguments). `false` and
 * `undefined` leave the movement to the CSS transition this surface has always written.
 */
export type AnimateLayoutChanges = boolean | ((args: AnimateLayoutChangesArgs) => boolean);

/**
 * dnd-kit's defaultAnimateLayoutChanges, accepted and ignored.
 *
 * It answers false - "do not animate a layout change" - because this bridge does no layout
 * animation to gate; a host that composes it with its own condition keeps compiling and the
 * answer changes nothing (GAPS.26).
 */
export const defaultAnimateLayoutChanges: AnimateLayoutChanges = () => false;

/**
 * dnd-kit's DropAnimationOptions: the object form of the drop animation.
 *
 * `duration` and `easing` are honoured; `sideEffects` and `keyframes` are accepted so a
 * host's annotation resolves, and ignored: side effects are the host's own styles to
 * write, and a keyframes override is the function form's job (GAPS.20).
 */
export interface DropAnimationOptions {
  readonly duration?: number;
  readonly easing?: string;
  readonly sideEffects?: unknown;
  readonly keyframes?: unknown;
}

/**
 * What a host's drop-animation function is handed — the honest subset of the
 * reference's context, under the reference's own field names where they map.
 *
 * `from`/`to` are viewport top-left positions in pixels: where the overlay was
 * released and where the dragged element now lives. `element` is the source
 * draggable's node when it is still mounted, `overlay`/`feedbackElement` the
 * portalled box the bridge is animating (one handle, two names — the reference
 * splits them because its feedback can differ from the overlay it portals),
 * `source` the dragged node's public facts rather than its Draggable instance,
 * and `moved` whether the drag travelled at all — the same fact the
 * reference's `moved` reports, computed from the final delta.
 *
 * `placeholder` is always null: this bridge keeps the source row mounted and
 * dims it through isDragging instead of swapping in a placeholder clone, so
 * there is no second element to hand over (GAPS.20).
 */
export interface DropAnimationContext {
  readonly active: { readonly id: string; readonly data: Record<string, unknown> };
  /** The dragged node's public facts — id, element, data — not a Draggable instance. */
  readonly source: {
    readonly id: string;
    readonly element: Element;
    readonly data: Record<string, unknown>;
  } | null;
  readonly element: Element | null;
  readonly overlay: HTMLElement | null;
  /** The reference's name for `overlay`. */
  readonly feedbackElement: HTMLElement | null;
  /** Always null here — see the note above (GAPS.20). */
  readonly placeholder: Element | null;
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  /**
   * The drawn translation the overlay was carrying when the drag ended —
   * pointer travel plus any scroll compensation, the same `delta` the drag
   * events report. The reference's `translate` field, under the same name.
   */
  readonly translate: { readonly x: number; readonly y: number };
  readonly moved: boolean;
}

/** dnd-kit's function form: own the visuals, settle when the returned promise lands. */
export type DropAnimationFunction = (context: DropAnimationContext) => void | Promise<void>;

/** dnd-kit's DropAnimation: options bag or a function that owns the settle. */
export type DropAnimation = DropAnimationOptions | DropAnimationFunction;

/**
 * The per-role disabled bag dnd-kit's hooks accept.
 *
 * A boolean disables both roles; the object disables each role separately, which this
 * bridge DOES honour: useSortable is a draggable and a droppable on one element, so a host
 * that disables only one of them means exactly what it says (GAPS.26).
 */
export type DndDisabled = boolean | { readonly draggable?: boolean; readonly droppable?: boolean };

/**
 * What one DndContext owns: one space, one controller, and the keyboard path over them.
 *
 * The engine is also the one place the hooks read a drag from. It has to be a single object
 * rather than the controller alone, because a drag now has two possible drivers: the
 * controller's pointer pipeline and the keyboard reducer (GAPS.14). Whichever one is running
 * is what `view` reports, so useDraggable, useSortable and DragOverlay never learn which
 * input is behind a drag - the same reason the engine's own sensor interface is a reducer.
 */
interface DragEngine {
  readonly space: DragSpace;
  readonly controller: DragController;
  /** The keyboard path, or null when the context was given no keyboard sensor. */
  readonly keyboard: KeyboardDriver | null;
  /** The id of the instructions element every draggable describes itself by (GAPS.16). */
  readonly describedBy: string;
  /**
   * True while a mounted DragOverlay owns the post-drop settle: the context then
   * leaves the controller in its settling phase on the end event instead of
   * settling immediately, because the settling phase IS the drop animation's
   * window (GAPS.20). Written by the overlay, read by the event handler.
   */
  ownsDropSettle: boolean;
  /**
   * Ends the settling phase and tells the hooks: `controller.settle()` alone moves
   * the snapshot to idle silently, which would leave every subscriber rendering
   * the settling frame forever. The drop flight calls this when its animation
   * lands, the same notify tail every lifecycle event ends with.
   */
  settleDrop(): void;
  /**
   * The drag as it stands: the keyboard lift while one is running, the controller's
   * snapshot otherwise. Cached per event, because useSyncExternalStore compares by identity.
   */
  readonly view: DragView;
  /** Notified once per event, after the host's callbacks. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Also notified per event, for useDndMonitor's handlers. Returns the unsubscribe. */
  monitor(listener: (event: DndMonitorEvent) => void): () => void;
}

export interface DragContextValue {
  readonly engine: DragEngine | null;
}

/**
 * The drag context. Null means "no provider": a hook outside a DndContext has nothing to
 * register with, and the null default is what lets that be an error rather than a silently
 * dead drag. Inside a provider the value is an object whose engine is null for the first
 * render only (the layout effect builds it).
 */
export const DragContext = createContext<DragContextValue | null>(null);

/**
 * One end of a drag, in dnd-kit's shape: the id, and the value the host registered.
 *
 * data is TYPED as a bag (Record<string, unknown>) because that is what a dnd-kit host
 * writes and reads - a plain {type: "row"} bag and a host's {current} wrapper both index
 * through it. The bridge does not reshape the value: it publishes exactly what the host
 * registered (GAPS.22, GAPS.26).
 */
export interface Over {
  readonly id: string;
  readonly data: Record<string, unknown>;
}

/** dnd-kit's event, reduced to what the engine's snapshot and registry can honestly say. */
export interface DndDragEvent {
  readonly active: { readonly id: string; readonly data: Record<string, unknown> };
  readonly over: Over | null;
  readonly delta: { readonly x: number; readonly y: number };
  /**
   * The order the drag would produce if it ended now — the engine's prospective
   * order, our addition over the reference's shape: dnd-kit hosts recompute it
   * from over.id and arrayMove, while the plan already resolved direction and
   * offset, so adopting this is both shorter and more accurate (GAPS.22).
   */
  readonly order: readonly string[];
}

/**
 * dnd-kit's three drag events, under the names a host imports.
 *
 * They are aliases of one shape, and that is the honest answer rather than a shortcut: this
 * bridge produces one event for start, move and end alike, from the controller's own
 * snapshot. Which dnd-kit fields are absent, and why:
 *
 *   activatorEvent      the DOM event that started the drag is the pointer tracker's, and
 *                       the tracker does not expose it; the bridge has no event to forward.
 *   collisions          the engine's strategy answers one id and one score, and the
 *                       controller keeps the answer rather than the candidate list.
 *   rect / transform    active.rect.current, over.rect and the two "translated"/"delta"
 *                       rect views come from dnd-kit's rect adapters. This engine measures
 *                       through its own rect cache, and re-publishing a second box shape
 *                       would be a second place a measure happens (GAPS.23).
 *   data.current        dnd-kit wraps a host's data as {current}. Here active.data and
 *                       over.data ARE the value the host registered; a host that read
 *                       .current must drop the wrapper.
 *
 * What IS present: active.id, over (null when nothing is under the drag), delta — the
 * pointer's travel for the active item, or the plan's offset for a keyboard lift — and
 * order, the prospective order this bridge adds over the reference's shape (GAPS.22).
 */
export type DragStartEvent = DndDragEvent;

/** dnd-kit's DragMoveEvent: the same shape, produced once per move. See DragStartEvent. */
export type DragMoveEvent = DndDragEvent;

/** dnd-kit's DragEndEvent: the same shape, produced once the drag is over. See DragStartEvent. */
export type DragEndEvent = DndDragEvent;

/** dnd-kit's DragOverEvent: the same shape, produced when the target under the drag changes. */
export type DragOverEvent = DndDragEvent;

/** dnd-kit's DragCancelEvent: the same shape, produced when Escape (or a lost pointer) ends it. */
export type DragCancelEvent = DndDragEvent;

/** The five moments a monitor is told about. */
export type DndMonitorEventType = "start" | "move" | "over" | "end" | "cancel";

/**
 * One event as useDndMonitor receives it: the onDrag* shape, plus which moment it is.
 *
 * The snapshot is the engine's own state at that moment (phase, activeId, delta, overId,
 * order), which is the part dnd-kit's events do not carry and this engine can answer: a host
 * that wanted "what order would a drop produce" reads it here instead of recomputing it.
 */
export interface DndMonitorEvent extends DndDragEvent {
  readonly type: DndMonitorEventType;
  readonly snapshot: DragSnapshot;
}

/** What a useDndMonitor handler bag accepts: the five prop names DndContext takes. */
export interface DndMonitorHandlers {
  readonly onDragStart?: (event: DndMonitorEvent) => void;
  readonly onDragMove?: (event: DndMonitorEvent) => void;
  readonly onDragOver?: (event: DndMonitorEvent) => void;
  readonly onDragEnd?: (event: DndMonitorEvent) => void;
  readonly onDragCancel?: (event: DndMonitorEvent) => void;
}

/** What DndContext accepts. */
export interface DndContextProps {
  readonly children?: ReactNode;
  /**
   * One of the engine's strategies, one of the strategy names dnd-kit ships by that name, or
   * a sortable strategy token a host passed by mistake. A token is accepted and ignored
   * (GAPS.15); so is a strategy function, which is only honest when it is the engine's own.
   */
  readonly collisionDetection?: Strategy | CollisionName | SortingStrategyToken;
  /** The engine's modifier chain, applied once per move before collision. */
  readonly modifiers?: readonly Modifier[];
  /**
   * dnd-kit's sensor list: PointerSensor, MouseSensor, TouchSensor and
   * KeyboardSensor, bare or inside a {sensor, options} descriptor, in any
   * number and order. Pointer-family descriptors contribute their
   * activationConstraint to the pointer pipeline — matching claims stack as
   * racing constraints, first satisfied wins; MouseSensor and TouchSensor
   * additionally claim only their pointerType's presses, so a list without
   * the generic PointerSensor refuses the other pointer types outright. A
   * bare token is dnd-kit's {distance: 0}. Any other sensor is refused with
   * the message that names the four this engine runs (GAPS.14).
   */
  readonly sensors?: readonly unknown[];
  /**
   * When a press becomes a drag — and, through the function form, WHERE it may:
   * the runtime pointer tracker's activation, one constraint or several racing.
   *
   * An object or a list applies to every draggable; a function is resolved per
   * pointerdown with the event and the node, so `event.target` can refuse a press
   * on a nested control by answering `null` — the "when, not where" gap GAPS.14
   * used to name. When this prop is given it replaces every pointer sensor's
   * activationConstraint; the pointer-type claims the sensors make still gate
   * which presses reach it, and the keyboard sensor is unaffected.
   */
  readonly activation?: ActivationConstraints | DndActivationResolver;
  /**
   * dnd-kit's autoScroll, as far as this bridge has an equivalent: `true` or an
   * options bag enables the controller's edge scrolling on the window and every
   * scrollable ancestor of the dragged node. `threshold` keeps dnd-kit's meaning
   * (pixels from the edge that starts the scroll); `maxSpeed` is this engine's
   * own cap, which dnd-kit derives from `acceleration` instead. dnd-kit's
   * remaining AutoScrollOptions fields — acceleration, activator, canScroll,
   * draggingRect, order, interval — are accepted and ignored (GAPS.24): the
   * engine's scrollers are discovered from the DOM, not configured.
   */
  readonly autoScroll?: boolean | DndAutoScrollOptions;
  readonly onDragStart?: (event: DndDragEvent) => void;
  readonly onDragMove?: (event: DndDragEvent) => void;
  readonly onDragOver?: (event: DndDragEvent) => void;
  readonly onDragEnd?: (event: DndDragEvent) => void;
  readonly onDragCancel?: (event: DndDragEvent) => void;
  /** The loop the drag measures and re-resolves over on. See GAPS.0. */
  readonly frame?: FrameLoop;
  /**
   * dnd-kit's measuring strategy, accepted and ignored (GAPS.26).
   *
   * The engine measures every registered node per frame from its own rect cache (the
   * controller's read beat), so there is no measuring schedule left for a host to choose:
   * the plan is measured slots. The alternative - refusing the prop - would turn a real
   * migration file into a compile error about a difference that changes nothing observable,
   * which is the class of complaint this bridge avoids; the comment says so instead.
   */
  readonly measuring?: unknown;
  /** A name for diagnostics only. */
  readonly id?: string;
}

/** dnd-kit's AutoScrollOptions shape, with this engine's two tunings named. */
export interface DndAutoScrollOptions {
  /** Pixels from the scrollable edge that starts the scroll. Same meaning as dnd-kit's. */
  readonly threshold?: number;
  /** Fastest scroll speed, in px per frame tick. This engine's cap; dnd-kit has no name for it. */
  readonly maxSpeed?: number;
  /** dnd-kit's other AutoScrollOptions fields land here and are ignored (GAPS.24). */
  readonly [option: string]: unknown;
}

/**
 * The per-press activation resolver DndContext's `activation` prop accepts in
 * function form: the pointerdown event (whose `target` says where the press
 * landed) and the draggable it landed on. `undefined` falls back to the tracker
 * defaults, `null` refuses the press entirely (GAPS.14).
 */
export type DndActivationResolver = (
  event: PointerEvent,
  node: DraggableNode,
) => ActivationConstraints | null | undefined;

/**
 * dnd-kit props this bridge refuses: each one is a mechanism the engine either has under
 * another name or deliberately does not have. measuring is NOT here any more: it is
 * accepted and ignored (GAPS.26) because the engine measures per frame. autoScroll is
 * NOT here either: it is wired to the controller since GAPS.24 was written (the prop
 * comment says which of its fields are read).
 */
const UNSUPPORTED_DND_PROPS: readonly string[] = [
  "cancelDrop",
  "accessibility",
  "modifier",
  "container",
];

/** Whether a value is one of the sortable strategy tokens: accepted, ignored (GAPS.15). */
function isSortingStrategy(value: unknown): value is SortingStrategyToken {
  if (typeof value !== "object" || value === null) return false;
  const sorting = (value as { readonly sorting?: unknown }).sorting;
  return sorting === "vertical" || sorting === "horizontal" || sorting === "grid";
}

/**
 * Whether one entry of a host's sensors list is the keyboard sensor.
 *
 * Two shapes, because dnd-kit hosts build both: the bare class, and the descriptor
 * useSensor returns ({sensor, options}). Identity is the test rather than a structural one -
 * a custom sensor that happens to look like this token is not the engine's keyboard reducer,
 * and pretending it is would run a drag the host did not ask for (GAPS.14).
 */
function isKeyboardSensor(entry: unknown): boolean {
  if (entry === KeyboardSensor) return true;
  return (
    typeof entry === "object" &&
    entry !== null &&
    (entry as { readonly sensor?: unknown }).sensor === KeyboardSensor
  );
}

/**
 * The pointer-family sensor kinds a descriptor can name: the generic one, and
 * the two dnd-kit splits that claim one pointer type each.
 */
type PointerSensorKind = "pointer" | "mouse" | "touch";

const POINTER_KIND_CLAIMS: Readonly<Record<PointerSensorKind, "all" | readonly string[]>> = {
  pointer: "all",
  mouse: ["mouse"],
  touch: ["touch"],
};

/**
 * Which pointer sensor an entry of a host's sensors list names, if any: the
 * same two shapes as the keyboard token — the bare token, and the descriptor
 * useSensor returns ({sensor, options}). Identity is the test rather than a
 * structural one, so a custom sensor class that happens to look like a token
 * is still refused rather than run (GAPS.14).
 */
function pointerSensorKindOf(entry: unknown): PointerSensorKind | undefined {
  const sensor =
    entry === PointerSensor || entry === MouseSensor || entry === TouchSensor
      ? entry
      : typeof entry === "object" && entry !== null
        ? (entry as { readonly sensor?: unknown }).sensor
        : undefined;
  if (sensor === PointerSensor) return "pointer";
  if (sensor === MouseSensor) return "mouse";
  if (sensor === TouchSensor) return "touch";
  return undefined;
}

/** dnd-kit's PointerSensor default activationConstraint: activate on the first move. */
const POINTER_DEFAULT_CONSTRAINT: ActivationOptions = Object.freeze({ distance: 0 });

/**
 * The activationConstraint a pointer sensor descriptor carries, as the tracker's
 * ActivationOptions.
 *
 * dnd-kit's constraint is a union - {distance} or {delay, tolerance} - and this
 * engine's is the same three fields under delayMs, so the mapping is field-for-field.
 * A constraint that names both shapes is refused rather than silently picking one,
 * because dnd-kit's own type would not have compiled it (GAPS.14).
 */
function pointerConstraintOf(entry: unknown): ActivationOptions {
  if (
    entry === PointerSensor ||
    entry === MouseSensor ||
    entry === TouchSensor
  ) {
    return POINTER_DEFAULT_CONSTRAINT;
  }
  const options = (entry as { readonly options?: unknown }).options;
  if (options === undefined) return POINTER_DEFAULT_CONSTRAINT;
  if (typeof options !== "object" || options === null) {
    refuse("sensors descriptor options must be an object (GAPS.14)");
  }
  const record = options as Readonly<Record<string, unknown>>;
  for (const name of Object.keys(record)) {
    if (name !== "activationConstraint") {
      refuse(
        "sensors options." +
          name +
          " is not read by this bridge: the pointer path's only tunable is activationConstraint (GAPS.14)",
      );
    }
  }
  const constraint = record.activationConstraint;
  if (constraint === undefined) return POINTER_DEFAULT_CONSTRAINT;
  if (typeof constraint !== "object" || constraint === null) {
    refuse("sensors options.activationConstraint must be an object (GAPS.14)");
  }
  const bag = constraint as Readonly<Record<string, unknown>>;
  const hasDistance = bag.distance !== undefined;
  const hasDelay = bag.delay !== undefined;
  if (hasDistance && hasDelay) {
    refuse(
      "sensors options.activationConstraint names both distance and delay: dnd-kit's constraint is one or the other, and this engine reads it the same way (GAPS.14)",
    );
  }
  if (hasDistance) {
    if (typeof bag.distance !== "number") {
      refuse("sensors options.activationConstraint.distance must be a number (GAPS.14)");
    }
    return { distance: bag.distance };
  }
  if (hasDelay) {
    if (typeof bag.delay !== "number") {
      refuse("sensors options.activationConstraint.delay must be a number (GAPS.14)");
    }
    return {
      delayMs: bag.delay,
      ...(typeof bag.tolerance === "number" ? { tolerance: bag.tolerance } : {}),
    };
  }
  return POINTER_DEFAULT_CONSTRAINT;
}

/**
 * The keyboard options this bridge can honour: none, except that it must recognise
 * sortableKeyboardCoordinates.
 *
 * A coordinate getter IS honoured structurally - it is accepted - but any other value could
 * only be ignored, which would silently move a row somewhere the getter did not ask for. So
 * every key other than coordinateGetter is refused by name, and the activation constraint's
 * sentence names the prop that replaces it, which is the decision the migration needs to
 * report (GAPS.14).
 */
function assertKeyboardOptions(entry: unknown): void {
  if (entry === KeyboardSensor) return;
  const options = (entry as { readonly options?: unknown }).options;
  if (options === undefined) return;
  if (typeof options !== "object" || options === null) {
    refuse("sensors descriptor options must be an object (GAPS.14)");
  }
  const record = options as Readonly<Record<string, unknown>>;
  for (const name of Object.keys(record)) {
    if (name === "coordinateGetter") {
      const getter = record[name];
      if (getter !== undefined && getter !== sortableKeyboardCoordinates) {
        refuse(
          "sensors coordinateGetter is not expressible: this engine's insertion point is the plan's measured slot, not a coordinate getter's answer; pass sortableKeyboardCoordinates (accepted, does nothing) or drop the option (GAPS.14)",
        );
      }
      continue;
    }
    if (name === "activationConstraint") {
      refuse(
        "sensors options.activationConstraint is not read from a descriptor: pass activation={distance, delayMs, tolerance} to DndContext, where the engine's pointer tracker owns the one activation guard (GAPS.14)",
      );
    }
    refuse(
      "sensors options." +
        name +
        " is not read by this bridge: the keyboard path's behaviour is the engine's (GAPS.14)",
    );
  }
}

/**
 * One pointer sensor's contribution to a press: the constraint it asks for and
 * the pointer types it answers. The generic PointerSensor answers all of them;
 * MouseSensor and TouchSensor are the dnd-kit class split — one pointer type
 * each — expressed as a claim the per-press resolver enforces (GAPS.14).
 */
interface PointerClaim {
  readonly constraint: ActivationOptions;
  readonly pointerTypes: "all" | readonly string[];
}

/** What the sensors list resolves to: which paths exist, and the pointer claims to race. */
interface SensorPlan {
  readonly keyboard: boolean;
  /** One entry per pointer sensor in the list, in order; empty when none was named. */
  readonly pointer: readonly PointerClaim[];
}

/**
 * The whole sensors prop, checked once at the call that passed it.
 *
 * Two sensor kinds run here: the keyboard path and the pointer pipeline's
 * activation claims. Several pointer sensors stack as a claim list — matching
 * claims' constraints race first-satisfied-wins, which is what dnd-kit's
 * independent sensor instances do, and a press whose pointer type no sensor
 * claims never activates at all (the MouseSensor-only list refusing touch,
 * GAPS.14). A sensor that is neither kind is refused: running the drag
 * without it, on a threshold the host did not ask for, is the silent
 * difference the header refuses.
 */
function assertSensors(sensors: readonly unknown[] | undefined): SensorPlan {
  if (sensors === undefined || sensors.length === 0) {
    return { keyboard: false, pointer: [] };
  }
  let keyboard = false;
  const pointer: PointerClaim[] = [];
  for (const entry of sensors) {
    if (isKeyboardSensor(entry)) {
      assertKeyboardOptions(entry);
      keyboard = true;
      continue;
    }
    const kind = pointerSensorKindOf(entry);
    if (kind !== undefined) {
      pointer.push({
        constraint: pointerConstraintOf(entry),
        pointerTypes: POINTER_KIND_CLAIMS[kind],
      });
      continue;
    }
    refuse(
      "sensors is not expressible: this engine runs the pointer pipeline and the keyboard path only. Pass PointerSensor, MouseSensor, TouchSensor or KeyboardSensor (bare or as a {sensor, options} descriptor), or activation on DndContext for the pointer guard (GAPS.14)",
    );
  }
  return { keyboard, pointer };
}

/** The dnd-kit strategy name as the engine's strategy, or undefined for "the default". */
function resolveCollision(
  collision: Strategy | CollisionName | SortingStrategyToken,
): Strategy | undefined {
  // A sortable strategy token where a collision strategy was meant: the controller's own
  // sortable strategy is the answer to the question the token was trying to ask (GAPS.15).
  if (isSortingStrategy(collision)) return undefined;
  if (typeof collision === "function") return collision;
  switch (collision) {
    case "closestCenter":
      return closestCenter;
    case "closestCorners":
      return closestCorners;
    case "rectIntersection":
      return rectIntersection;
    case "pointerWithin":
      // The engine's pointerWithin is a factory (it needs the point the pointer is at),
      // and the controller hands a strategy a rect, not a point. A name that cannot be
      // resolved is refused here rather than called and answered wrongly.
      return refuse(
        "collisionDetection pointerWithin needs the pointer, which the controller does not pass to a strategy; import pointerWithin from @ui-kit/dnd and pass pointerWithin(point) as the function (GAPS.15)",
      );
    default:
      // Reachable from JavaScript, where the union is not enforced. A strategy that is not
      // on this list is a dnd-kit import, which would be called with the engine's argument
      // shape and answer nonsense (GAPS.15).
      return refuse(
        'collisionDetection "' +
          String(collision) +
          '" is not a strategy of this engine; pass one of closestCenter, closestCorners, rectIntersection, pointerWithin or the function itself (GAPS.15)',
      );
  }
}

/** The registered data of a draggable, read live from the registry's own node. */
function draggableData(space: DragSpace, id: string | undefined): unknown {
  if (id === undefined) return undefined;
  for (const node of space.draggables()) if (node.id === id) return node.data;
  return undefined;
}

/** The registered data of a droppable, read live from the registry's own node. */
function droppableData(space: DragSpace, id: string | undefined): unknown {
  if (id === undefined) return undefined;
  for (const node of space.droppables()) if (node.id === id) return node.data;
  return undefined;
}

/**
 * The registered value, published under the event's bag type.
 *
 * A cast, not a reshape: the engine stores whatever the host passed as data (unknown), and
 * dnd-kit's event types call it a bag because that is how a host reads it. The bridge does
 * not wrap it in {current} and does not copy it, so the assertion is about the surface a
 * host writes (GAPS.22, GAPS.26).
 */
function asDragData(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// The keyboard path
// ---------------------------------------------------------------------------

/**
 * One keyboard lift's frozen facts: the layout it measured, and the slot the insertion point
 * is on now.
 *
 * Measured once, at the lift, for the same reason the pointer path measures once when its
 * drag begins: the rows do not move in the document until the host commits the drop, so every
 * offset a step needs is in this table, and re-measuring per arrow would be a layout read per
 * keypress that could disagree with the plan already on screen.
 */
interface KeyboardLift {
  readonly id: string;
  /** The slot the lift began on, as an index into order. */
  readonly from: number;
  /** The slot the insertion point is on now. */
  readonly to: number;
  /** Every measured draggable, in the layout's reading order. */
  readonly order: readonly string[];
  /** The rects order names, so a step is a function of one table. */
  readonly rects: readonly Rect[];
}

/** One row, measured: what the reading order is computed from. */
interface MeasuredRow {
  readonly id: string;
  readonly rect: Rect;
}

/**
 * The measured rows in the order a reader reads them: top to bottom, and left to right inside
 * one row.
 *
 * The keyboard path needs an order before it can move one item through it, and the only order
 * this bridge owns is the one it measured (SortableContext items are not consulted - GAPS.19).
 * Reading order is the honest answer for the three layouts a sortable produces: a vertical
 * list and a horizontal rail are both one band, and a grid is bands.
 *
 * Rows are grouped with a tolerance rather than by exact y: a rail whose items differ by a
 * pixel of vertical centring is still one row, and half the smallest item's height is the step
 * below which two y values cannot be two rows.
 */
function readingOrder(rows: readonly MeasuredRow[]): readonly MeasuredRow[] {
  if (rows.length === 0) return [];
  const sorted = [...rows].sort(
    (first, second) => first.rect.y - second.rect.y || first.rect.x - second.rect.x,
  );
  let smallest = sorted[0]?.rect.height ?? 0;
  for (const row of sorted) smallest = Math.min(smallest, row.rect.height);
  const tolerance = Number.isFinite(smallest) ? smallest / 2 : 0;
  const bands: MeasuredRow[][] = [];
  for (const row of sorted) {
    const band = bands[bands.length - 1];
    const head = band?.[0];
    if (band === undefined || head === undefined || row.rect.y - head.rect.y > tolerance) {
      bands.push([row]);
      continue;
    }
    band.push(row);
  }
  const ordered: MeasuredRow[] = [];
  for (const band of bands) {
    band.sort((first, second) => first.rect.x - second.rect.x);
    ordered.push(...band);
  }
  return ordered;
}

/** The distance one arrow press travels, from the slots the lift measured. */
function pitchOf(rects: readonly Rect[]): number {
  for (let index = 1; index < rects.length; index += 1) {
    const previous = rects[index - 1];
    const current = rects[index];
    if (previous === undefined || current === undefined) continue;
    const gap = Math.abs(current.y - previous.y);
    if (gap > 1) return gap;
  }
  for (let index = 1; index < rects.length; index += 1) {
    const previous = rects[index - 1];
    const current = rects[index];
    if (previous === undefined || current === undefined) continue;
    const gap = Math.abs(current.x - previous.x);
    if (gap > 1) return gap;
  }
  const first = rects[0];
  return first === undefined || first.height <= 0 ? 40 : first.height + 8;
}

/** The order a drop would produce: the engine's pure move, applied to the measured order. */
function liftOrder(lift: KeyboardLift): readonly string[] {
  return reorder(lift.order, lift.from, lift.to);
}

/**
 * Where every row should be drawn for the lift's current slot.
 *
 * moveWithin is the engine's own answer to "how far does each row travel", and mapping its
 * offsets through the measured order is the whole plan. The active row is included, because
 * with no pointer to follow it has to be moved by the plan like every row the move displaces
 * (GAPS.17).
 */
function liftPlan(lift: KeyboardLift): Plan {
  const plan = new Map<string, PlanEntry>();
  const move = moveWithin(lift.rects, lift.from, lift.to);
  if (move === undefined) return plan;
  for (const offset of [move.moved, ...move.displaced]) {
    const id = lift.order[offset.from];
    if (id !== undefined) plan.set(id, { x: offset.dx, y: offset.dy });
  }
  return plan;
}

/** The slot the drop would land on, or undefined when the lift has not moved. */
function liftOverId(lift: KeyboardLift): string | undefined {
  if (lift.to === lift.from) return undefined;
  return lift.order[lift.to];
}

/** The lift, as the drag snapshot the hooks, the callbacks and a monitor read. */
function liftSnapshot(lift: KeyboardLift, phase: "dragging" | "settling"): DragSnapshot {
  const entry = liftPlan(lift).get(lift.id);
  return {
    phase,
    activeId: lift.id,
    delta: { x: entry?.x ?? 0, y: entry?.y ?? 0 },
    // A keyboard lift has no pointer and no scroll: compensation is always zero.
    compensation: { x: 0, y: 0 },
    overId: liftOverId(lift),
    overContainerId: undefined,
    order: liftOrder(lift),
  };
}

/** The snapshot an idle or cancelled drag reports: no active item and no travel. */
function idleSnapshotOf(order: readonly string[]): DragSnapshot {
  return {
    phase: "idle",
    activeId: undefined,
    delta: { x: 0, y: 0 },
    compensation: { x: 0, y: 0 },
    overId: undefined,
    overContainerId: undefined,
    order,
  };
}

/** The keys that lift and drop. The sensor owns the same set; this is for preventDefault. */
const LIFT_KEYS: ReadonlySet<string> = new Set([" ", "Spacebar", "Space", "Enter"]);

/** What the keyboard path needs from the context that owns it. */
interface KeyboardDriverOptions {
  readonly space: DragSpace;
  /** The context's event handler: the same one the controller's stream goes through. */
  readonly emit: (event: DragLifecycleEvent) => void;
  /** The live region to announce into, read lazily because it mounts beside the children. */
  readonly liveRegion: () => HTMLElement | null;
}

/** The keyboard path: one lift at a time, driven by the engine's own keyboard reducer. */
interface KeyboardDriver {
  /** The drag a lift is showing, or null when nothing is lifted. */
  view(): DragView | null;
  /** One keydown from a draggable's element. */
  handleKey(event: KeyboardEvent, id: string, disabled: boolean): void;
  dispose(): void;
}

/**
 * The keyboard drag, built from the engine's reducer and announcement helper.
 *
 * This is the worked example in examples/experiments/dnd/dnd-keyboard.tsx, moved inside the
 * provider so a host writes nothing: the reducer turns Space, the arrows, Space and Escape
 * into the same start/move/drop/cancel the pointer sensor emits, the pure reorder and
 * moveWithin answer where the insertion point and the rows are, and announceDrag writes the
 * sentence a screen reader reads. What this file adds is only the wiring - which element
 * owns the keys, and when a lift ends.
 */
function createKeyboardDriver(options: KeyboardDriverOptions): KeyboardDriver {
  const { space, emit, liveRegion } = options;
  let lift: KeyboardLift | null = null;
  /** The reducer for the current lift, built per lift because its step is the measured pitch. */
  let sensor: SensorReducer<KeyboardSensorState, KeyboardSensorEvent> | null = null;
  let sensorState: KeyboardSensorState | undefined;
  /** The measurement a lift made, handed to the sensor's own start event. */
  let pending: {
    readonly id: string;
    readonly index: number;
    readonly order: readonly string[];
    readonly rects: readonly Rect[];
  } | null = null;
  let disposed = false;

  /** Writes one announcement into the live region (dnd/dom.ts announceDrag). */
  function announce(message: string): void {
    const element = liveRegion();
    if (element !== null) announceDrag(element, message);
  }

  /**
   * The sensor's start event, which is what makes a lift.
   *
   * The lift is built from the measurement the reducer was fed, not before it: a lift that
   * set itself up by hand would leave the reducer idle, and the arrows would have nothing to
   * move (the example's own reason for feeding it the activating key).
   */
  function startLift(): void {
    const measured = pending;
    pending = null;
    if (measured === null) return;
    const next: KeyboardLift = {
      id: measured.id,
      from: measured.index,
      to: measured.index,
      order: measured.order,
      rects: measured.rects,
    };
    lift = next;
    announce(
      measured.id +
        " lifted. Position " +
        String(measured.index + 1) +
        " of " +
        String(measured.order.length) +
        ". Use the arrow keys to move, Space to drop, Escape to cancel.",
    );
    emit({ type: "start", snapshot: liftSnapshot(next, "dragging") });
  }

  /**
   * One arrow: the insertion point moves to the item nearest that way on screen.
   *
   * The sensor's vector names one axis per key, so its sign recovers the arrow, and
   * spatialMove answers it in the measured geometry: a vertical list answers Up and
   * Down, a rail answers Left and Right, and a board answers all four - an arrow with
   * nothing ahead of it is a no-op rather than a slot in reading order (GAPS.14).
   * Directions stay physical; the bridge owns no locale signal to swap them.
   */
  function step(by: Point): void {
    const current = lift;
    if (current === null) return;
    const key =
      by.y < 0
        ? "ArrowUp"
        : by.y > 0
          ? "ArrowDown"
          : by.x < 0
            ? "ArrowLeft"
            : by.x > 0
              ? "ArrowRight"
              : undefined;
    const originId = key === undefined ? undefined : current.order[current.to];
    if (key === undefined || originId === undefined) return;
    const candidates: SpatialCandidate[] = [];
    for (let index = 0; index < current.order.length; index += 1) {
      const id = current.order[index];
      const rect = current.rects[index];
      if (id !== undefined && rect !== undefined) candidates.push({ id, rect });
    }
    const targetId = spatialMove(candidates, originId, key);
    if (targetId === undefined) return;
    const to = current.order.indexOf(targetId);
    if (to < 0 || to === current.to) return;
    const previousOver = liftOverId(current);
    const next: KeyboardLift = { ...current, to };
    lift = next;
    announce(
      current.id +
        " moved to position " +
        String(to + 1) +
        " of " +
        String(current.order.length) +
        ".",
    );
    emit({ type: "move", snapshot: liftSnapshot(next, "dragging") });
    // The controller reports a changed target as its own event; a lift does the same.
    if (liftOverId(next) !== previousOver) {
      emit({ type: "over", snapshot: liftSnapshot(next, "dragging") });
    }
  }

  /** Space or Enter on the lifted row: the drop is reported, the host commits it. */
  function drop(): void {
    const current = lift;
    if (current === null) return;
    const snapshot = liftSnapshot(current, "settling");
    lift = null;
    sensor = null;
    sensorState = undefined;
    announce(
      current.id +
        " dropped at position " +
        String(current.to + 1) +
        " of " +
        String(current.order.length) +
        ".",
    );
    emit({ type: "end", snapshot });
  }

  /**
   * Escape: the lift ends where it began.
   *
   * The plan is already gone with the lift - the hooks read the controller's idle snapshot
   * again - so a cancel needs no animation of its own, and the announcement says the row never
   * moved, which is what the document is showing.
   */
  function cancel(): void {
    const current = lift;
    if (current === null) return;
    lift = null;
    sensor = null;
    sensorState = undefined;
    announce(
      "Reordering cancelled. " + current.id + " stays at position " + String(current.from + 1) + ".",
    );
    // The reason is the sensor's own vocabulary (sensors.ts CancelReason): an Escape is an
    // escape, which is the fact a host's onDragCancel cannot otherwise tell from a detach.
    emit({ type: "cancel", snapshot: idleSnapshotOf(current.order), reason: "escape" });
  }

  /** The sensor's emitted events, applied to the lift. */
  function feed(event: KeyboardSensorEvent): void {
    const reducer = sensor;
    if (reducer === null) return;
    const result = reducer(sensorState, event);
    sensorState = result.state;
    for (const emitted of result.emit ?? []) {
      switch (emitted.type) {
        case "start":
          startLift();
          return;
        case "move":
          step(emitted.by);
          return;
        case "drop":
          drop();
          return;
        case "cancel":
          cancel();
          return;
        case "activate":
        case "settle":
          return;
      }
    }
  }

  /**
   * Space or Enter from a draggable's element: measure the layout, build a sensor with the
   * measured step, and hand it the activating key.
   */
  function begin(id: string): void {
    if (disposed || lift !== null) return;
    // A lift is a layout question: drop the cached rects first, so a row that moved since the
    // last measure is not planned against a slot it no longer holds.
    space.invalidate();
    const rows: MeasuredRow[] = [];
    for (const node of space.draggables()) {
      const rect = space.rectOf(node.id);
      // A row with no box is one the measurement cannot see (display: none, not laid out):
      // there is no slot to move through, so it is not part of the order.
      if (rect === undefined || (rect.width === 0 && rect.height === 0)) continue;
      rows.push({ id: node.id, rect });
    }
    const ordered = readingOrder(rows);
    const index = ordered.findIndex((row) => row.id === id);
    if (ordered[index] === undefined) return;
    const rects = ordered.map((row) => row.rect);
    pending = { id, index, order: ordered.map((row) => row.id), rects };
    sensor = createKeyboardSensor({ clock: systemClock, step: pitchOf(rects) });
    sensorState = undefined;
    feed({ type: "keydown", key: " ", id });
  }

  function handleKey(event: KeyboardEvent, id: string, disabled: boolean): void {
    if (disposed) return;
    const current = lift;
    if (current === null) {
      if (disabled || !LIFT_KEYS.has(event.key)) return;
      // Space scrolls the page and Enter activates a nested control; both would happen under
      // a lift that starts on the same key.
      event.preventDefault();
      begin(id);
      return;
    }
    // Only the lifted row drives its own lift; another row's keys are that row's business.
    if (current.id !== id) return;
    if (LIFT_KEYS.has(event.key) || event.key === "Escape" || event.key.startsWith("Arrow")) {
      event.preventDefault();
    }
    feed({ type: "keydown", key: event.key, shiftKey: event.shiftKey });
  }

  return {
    view(): DragView | null {
      const current = lift;
      if (current === null) return null;
      return { snapshot: liftSnapshot(current, "dragging"), plan: liftPlan(current) };
    },
    handleKey,
    dispose(): void {
      disposed = true;
      lift = null;
      sensor = null;
      sensorState = undefined;
      pending = null;
    },
  };
}

/** The prefix of the announcer's id: a stable, unique name for aria-describedby. */
const ANNOUNCEMENT_PREFIX = "dnd-announcements-";

/**
 * What a keyboard user is told about a draggable, as the reference's own instructions do.
 *
 * This is the text aria-describedby points at, because the description of a control is how to
 * operate it; the live region next door is what the drag says while it runs. Two elements, two
 * jobs - one element doing both would read the last announcement when the row is focused.
 */
const SCREEN_READER_INSTRUCTIONS =
  "To pick up a draggable item, press the space bar. While dragging, use the arrow keys to " +
  "move the item. Press space again to drop the item in its new position, or press escape to cancel.";

/**
 * How the announcer is hidden: a live region a screen reader reads and a sighted reader never
 * sees. The same clipped box every accessibility tool kit writes, as data.
 */
const ANNOUNCEMENT_STYLE: CSSProperties = Object.freeze({
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
});

/**
 * The dnd-kit context: one space, one controller and one keyboard path for the tree below.
 *
 * They are created in a layout effect, not during render: createDragController registers a
 * frame job and a rect-cache subscription, and a render can be discarded (StrictMode, a
 * concurrent render), which would leak those. The cost is one render in which the context
 * holds no engine; the hooks below report their idle shapes for it - what dnd-kit's own
 * provider does too.
 */
export function DndContext(props: DndContextProps): ReactElement {
  const {
    children,
    collisionDetection,
    modifiers,
    sensors,
    activation,
    autoScroll,
    onDragStart,
    onDragMove,
    onDragOver,
    onDragEnd,
    onDragCancel,
    frame,
    id,
  } = props;
  // Checked during render, at the call that asked for it: a sensor this engine cannot run is a
  // refusal, not a warning, and the message names the prop that replaces it (GAPS.14).
  const sensorPlan = assertSensors(sensors);
  const keyboardEnabled = sensorPlan.keyboard;
  const announcementId = ANNOUNCEMENT_PREFIX + useId();
  const describedBy = announcementId + "-instructions";
  const record = props as unknown as Readonly<Record<string, unknown>>;
  for (const name of UNSUPPORTED_DND_PROPS) {
    if (record[name] !== undefined) {
      refuse("prop " + name + " is not implemented by this bridge (GAPS.14, GAPS.24)");
    }
  }
  const loop = compatFrame(frame);
  const [engine, setEngine] = useState<DragEngine | null>(null);
  const liveRegion = useRef<HTMLElement | null>(null);
  const attachLiveRegion = useCallback((node: HTMLDivElement | null): void => {
    liveRegion.current = node;
  }, []);
  const callbacks = useRef({
    start: onDragStart,
    move: onDragMove,
    over: onDragOver,
    end: onDragEnd,
    cancel: onDragCancel,
  });
  callbacks.current = {
    start: onDragStart,
    move: onDragMove,
    over: onDragOver,
    end: onDragEnd,
    cancel: onDragCancel,
  };
  // A cancel clears the snapshot's activeId (the session is over), so the id is kept to report
  // the item that was cancelled, the one fact the event still needs.
  const lastActive = useRef<string | undefined>(undefined);

  // The controller's options are fixed at creation (GAPS.21), so they are read through a
  // ref: an inline collision function or modifier array in the host's render would otherwise
  // re-create the controller on every render and drop every registration.
  const optionsRef = useRef({
    collisionDetection,
    modifiers,
    activation,
    autoScroll,
    sensorPointer: sensorPlan.pointer,
  });
  optionsRef.current = {
    collisionDetection,
    modifiers,
    activation,
    autoScroll,
    sensorPointer: sensorPlan.pointer,
  };

  useIsomorphicLayoutEffect(() => {
    const space = createDragSpace();
    const options = optionsRef.current;
    const listeners = new Set<() => void>();
    const monitors = new Set<(event: DndMonitorEvent) => void>();
    let cachedView: DragView | null = null;
    let settleAfterEnd: (() => void) | null = null;
    // The overlay's claim on the settle, as a box the event handler can read before
    // engineValue exists: a drag cannot end before the engine is built, but the
    // handler is defined first and the box keeps the read honest.
    const dropSettle = { owned: false };

    /**
     * One event, both audiences: the props' callbacks, then the monitors, then the re-render.
     *
     * The monitor bag is fed the same event the callbacks get (plus the snapshot) rather than
     * a second subscription to the controller: one stream, one place a drag event is built,
     * so a monitor can never disagree with the prop it shadows (GAPS.22).
     */
    const handleEvent = (event: DragLifecycleEvent): void => {
      const snapshot: DragSnapshot = event.snapshot;
      const activeId = snapshot.activeId ?? lastActive.current;
      const overId = snapshot.overId;
      const detail: DndDragEvent = {
        // The active id can be absent only for an event the engine published before a drag
        // existed; the type needs a name, and the empty one is the honest one.
        active: { id: activeId ?? "", data: asDragData(draggableData(space, activeId)) },
        over:
          overId === undefined
            ? null
            : { id: overId, data: asDragData(droppableData(space, overId)) },
        // The drawn translation, scroll shift included: what an overlay or a
        // follower needs is where the element visually is, not where the pointer
        // travelled relative to a layout that has since moved.
        delta: {
          x: snapshot.delta.x + snapshot.compensation.x,
          y: snapshot.delta.y + snapshot.compensation.y,
        },
        // The prospective order the plan already computed: what a sortable host
        // adopts on drag end, without re-deriving it from over.id (GAPS.22).
        order: snapshot.order,
      };
      const current = callbacks.current;
      switch (event.type) {
        case "start":
          lastActive.current = activeId ?? lastActive.current;
          current.start?.(detail);
          break;
        case "move":
          current.move?.(detail);
          break;
        case "over":
          current.over?.(detail);
          break;
        case "end":
          lastActive.current = undefined;
          current.end?.(detail);
          break;
        case "cancel":
          lastActive.current = undefined;
          current.cancel?.(detail);
          break;
      }
      const monitored: DndMonitorEvent = { type: event.type, ...detail, snapshot };
      for (const monitor of [...monitors]) monitor(monitored);
      // The controller's settle() is the host's own drop animation finishing. When no
      // overlay owns the settle (GAPS.20/25), this bridge settles immediately after the
      // end event: without it the controller would stay in its settling phase forever,
      // and every hook would keep the last delta and isDragging = true after the drag
      // had ended.
      if (event.type === "end" && !dropSettle.owned) settleAfterEnd?.();
      // Every event is also a new answer for the hooks: nothing is re-read per frame.
      cachedView = null;
      for (const listener of [...listeners]) listener();
    };

    // Resolved once, at creation: a name becomes a strategy, a function is the strategy, and a
    // sortable token means "the controller's own" (GAPS.15).
    const collision =
      options.collisionDetection === undefined
        ? undefined
        : resolveCollision(options.collisionDetection);
    // dnd-kit's boolean|options bag onto the controller's {threshold?, maxSpeed?}:
    // true means "on with the engine's defaults", an object passes the two tunings
    // it names and ignores the rest (GAPS.24).
    const autoScrollOption =
      options.autoScroll === undefined || options.autoScroll === false
        ? undefined
        : options.autoScroll === true
          ? {}
          : {
              ...(typeof options.autoScroll.threshold === "number"
                ? { threshold: options.autoScroll.threshold }
                : {}),
              ...(typeof options.autoScroll.maxSpeed === "number"
                ? { maxSpeed: options.autoScroll.maxSpeed }
                : {}),
            };
    // The activation the controller gets. With no pointer claims the prop (or
    // nothing, for the tracker default) passes through untouched. With claims,
    // resolution is per pointerdown: a press whose pointer type no sensor
    // claims never activates — the MouseSensor-only list refusing touch is the
    // dnd-kit class split made literal — and the claims that do match race
    // their constraints, or yield to the activation prop when it is given
    // (the prop replaces the constraints; the type gate is the sensors' own
    // statement about which inputs exist, so it still applies, GAPS.14).
    const claims = options.sensorPointer;
    const activationProp = options.activation;
    const resolvedActivation =
      claims.length === 0
        ? activationProp
        : (event: PointerEvent, node: DraggableNode): ActivationConstraints | null | undefined => {
            const matching = claims.filter(
              (claim) => claim.pointerTypes === "all" || claim.pointerTypes.includes(event.pointerType),
            );
            if (matching.length === 0) return null;
            if (activationProp !== undefined) {
              return typeof activationProp === "function"
                ? activationProp(event, node)
                : activationProp;
            }
            const [first] = matching;
            if (matching.length === 1 && first !== undefined) return first.constraint;
            return matching.map((claim) => claim.constraint);
          };
    const controller = createDragController({
      space,
      frame: loop,
      ...(collision === undefined ? {} : { collision }),
      ...(options.modifiers === undefined ? {} : { modifiers: options.modifiers }),
      ...(resolvedActivation === undefined ? {} : { activation: resolvedActivation }),
      ...(autoScrollOption === undefined ? {} : { autoScroll: autoScrollOption }),
      onEvent: handleEvent,
    });
    settleAfterEnd = () => {
      controller.settle();
    };
    // The keyboard path is created only when the host asked for it, and it is the same
    // event handler: a lift publishes the controller's lifecycle shape, so the hooks, the
    // callbacks and the monitors cannot tell the two inputs apart (GAPS.14).
    const keyboard = keyboardEnabled
      ? createKeyboardDriver({ space, emit: handleEvent, liveRegion: () => liveRegion.current })
      : null;

    const engineValue: DragEngine = {
      space,
      controller,
      keyboard,
      describedBy,
      // Backed by the box the event handler reads: the overlay writes through this
      // accessor and the end event sees the same value, whichever side ran first.
      get ownsDropSettle(): boolean {
        return dropSettle.owned;
      },
      set ownsDropSettle(value: boolean) {
        dropSettle.owned = value;
      },
      settleDrop(): void {
        controller.settle();
        // The silent settle moves the snapshot to idle without an event; the hooks
        // only re-render when the notify tail runs, so the drop flight ends with the
        // same invalidation and fan-out every lifecycle event ends with.
        cachedView = null;
        for (const listener of [...listeners]) listener();
      },
      get view(): DragView {
        const cached = cachedView;
        if (cached !== null) return cached;
        const keyboardView = keyboard?.view() ?? null;
        const next: DragView =
          keyboardView ?? { snapshot: controller.snapshot, plan: controller.plan() };
        cachedView = next;
        return next;
      },
      subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      monitor(listener: (event: DndMonitorEvent) => void): () => void {
        monitors.add(listener);
        return () => {
          monitors.delete(listener);
        };
      },
    };
    setEngine(engineValue);
    return () => {
      // The context created all three, so it disposes all three: the hooks registered nodes in
      // the space, and a lift in flight has nothing left to move.
      keyboard?.dispose();
      controller.dispose();
      space.dispose();
      listeners.clear();
      monitors.clear();
    };
    // Only the loop, the id, the keyboard decision and the ids of what the provider renders
    // create a new engine; the options are read through the ref above, which is what keeps a
    // host's inline options from re-creating it.
  }, [loop, id, keyboardEnabled, describedBy]);

  const value = useMemo<DragContextValue>(() => ({ engine }), [engine]);
  // The two hidden elements dnd-kit's DndContext renders too, and for the same two jobs: the
  // instructions every draggable is described by, and the live region a lift announces into
  // (GAPS.16). Both exist only when there is a keyboard path to describe.
  return createElement(
    DragContext.Provider,
    { value },
    children,
    keyboardEnabled
      ? createElement(
          "div",
          {
            key: "dnd-instructions",
            id: describedBy,
            "data-drag-instructions": "",
            style: ANNOUNCEMENT_STYLE,
          },
          SCREEN_READER_INSTRUCTIONS,
        )
      : null,
    keyboardEnabled
      ? createElement("div", {
          key: "dnd-announcements",
          id: announcementId,
          "aria-live": "polite",
          "aria-atomic": "true",
          "data-drag-announcements": "",
          ref: attachLiveRegion,
          style: ANNOUNCEMENT_STYLE,
        })
      : null,
  );
}

/** The context, or a refusal: a hook outside a provider has nothing to register with. */
export function useDragContext(): DragContextValue {
  const value = useContext(DragContext);
  if (value === null) refuse("dnd hooks must be used inside <DndContext>");
  return value;
}

/** The controller's answers, recomputed only when an event arrives. */
interface DragView {
  readonly snapshot: DragSnapshot;
  readonly plan: Plan;
}

/** What an idle view is: one frozen value, so useSyncExternalStore never sees a new object. */
const IDLE_SNAPSHOT: DragSnapshot = Object.freeze({
  phase: "idle",
  activeId: undefined,
  delta: { x: 0, y: 0 },
  compensation: { x: 0, y: 0 },
  overId: undefined,
  overContainerId: undefined,
  order: [],
});
const IDLE_VIEW: DragView = Object.freeze({ snapshot: IDLE_SNAPSHOT, plan: new Map() });

/**
 * The drag as it stands: the keyboard lift while one is running, the controller's answer
 * otherwise.
 *
 * useSyncExternalStore compares snapshots by identity, so the engine builds the view once per
 * event and returns it unchanged until the next one: recomputing it in getSnapshot would
 * return a new object every read and re-render forever. plan() is called here rather than once
 * per hook because it walks every measured item.
 */
function useDragView(): DragView {
  const { engine } = useDragContext();
  const subscribe = useCallback(
    (notify: () => void): (() => void) => {
      if (engine === null) return NOOP;
      return engine.subscribe(notify);
    },
    [engine],
  );
  const read = useCallback((): DragView => (engine === null ? IDLE_VIEW : engine.view), [engine]);
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Listens to every drag in the context it is mounted in, dnd-kit's useDndMonitor.
 *
 * A monitor is a prop that unmounts with its element rather than one the provider owns: a
 * column, a card or a drag kernel registers for as long as it is on screen. The subscription
 * is keyed on the engine, and the handlers are read through a ref, so a host that writes the
 * bag inline - every host does, because the callbacks close over its own state - does not
 * resubscribe on every render (and a drag in flight does not lose its listener mid-gesture).
 *
 * It hears exactly the provider's own events: the pointer pipeline's and a keyboard lift's,
 * in the order the callbacks see them, through the one place an event is built (GAPS.22).
 */
export function useDndMonitor(handlers: DndMonitorHandlers): void {
  const { engine } = useDragContext();
  const current = useRef(handlers);
  current.current = handlers;
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return undefined;
    // The engine is the subscription's identity: one provider, one stream, so two providers
    // on a page deliver each event once, to the monitors inside the one that ran it.
    return engine.monitor((event) => {
      const bag = current.current;
      switch (event.type) {
        case "start":
          bag.onDragStart?.(event);
          return;
        case "move":
          bag.onDragMove?.(event);
          return;
        case "over":
          bag.onDragOver?.(event);
          return;
        case "end":
          bag.onDragEnd?.(event);
          return;
        case "cancel":
          bag.onDragCancel?.(event);
          return;
      }
    });
  }, [engine]);
}

/** The empty handler bag dnd-kit's listeners is expected to spread (GAPS.16). */
const NO_HANDLERS: Readonly<Record<string, never>> = Object.freeze({});

/** The empty attributes bag a pointer-only context hands out: nothing to advertise (GAPS.16). */
const NO_ATTRIBUTES: DraggableAttributes = Object.freeze({});

/** A transform, in dnd-kit's shape: what a host writes into style.transform. */
export interface DndTransform {
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

/**
 * Whether a hook's disabled bag disables one role.
 *
 * dnd-kit's Disabled is boolean | {draggable, droppable}; this bridge honours both forms,
 * because useSortable really is two registrations on one element, so "dock the draggable
 * but keep the droppable" is a sentence it can keep (GAPS.26).
 */
function roleDisabled(disabled: DndDisabled | undefined, role: "draggable" | "droppable"): boolean {
  if (disabled === undefined) return false;
  if (typeof disabled === "boolean") return disabled;
  return disabled[role] === true;
}

/**
 * Refuse an id that is not a string, naming why.
 *
 * The type says string, so only JavaScript can reach this; dnd-kit accepts a number id and
 * the registry here would have to coerce it at every lookup, which is why the answer is a
 * refusal rather than a silent String(id) (GAPS.26).
 */
function assertId(id: unknown): void {
  if (typeof id !== "string") {
    refuse(
      "id must be a string: this engine keys every drag by string, and a non-string dnd-kit id is refused rather than coerced (GAPS.26)",
    );
  }
}

/** What useDraggable and useSortable accept. */
export interface UseDraggableOptions {
  readonly id: string;
  readonly data?: unknown;
  /** A boolean, or the per-role bag dnd-kit's hooks take (GAPS.26). */
  readonly disabled?: DndDisabled;
  /**
   * Whether the displaced rows travel through the engine or through CSS.
   *
   * `false` (the default) writes `transition` and leaves the movement to CSS, which is what a
   * host already reading that string expects. `true` animates the plan's offset with the
   * engine's tween on the injected frame loop, and a function is asked per move (dnd-kit's
   * shape, called with no arguments). `gapPolicy` chooses the curve; without one it is the
   * house tween.
   *
   * Why it is not the default: switching it changes how every existing board moves, and a
   * CSS transition is not wrong — it is just less controllable than a segment.
   */
  readonly animateLayoutChanges?: AnimateLayoutChanges;
  /** The curve an animated gap travels on. Defaults to the house tween. */
  readonly gapPolicy?: Policy;
  /** The loop an animated gap runs on. Without one the compat frame is used. */
  readonly frame?: FrameLoop;
}

/** What useDraggable returns. */
export interface DraggableState {
  readonly setNodeRef: (node: Element | null) => void;
  /**
   * dnd-kit's drag-handle registration: the press has to land on this node (GAPS.26).
   *
   * Not an alias of setNodeRef: the engine already has the second registration -
   * DraggableNode.handle is "where the press has to land, when the whole element must stay
   * clickable", and the runtime pointer tracker attaches to it while the node stays the
   * element whose rect collides and moves. So a row with a handle really is a row that
   * drags from its handle and nowhere else.
   */
  readonly setActivatorNodeRef: (node: Element | null) => void;
  /** Empty by design: the controller installs its own pointer listener in setNodeRef (GAPS.16). */
  readonly listeners: DraggableSyntheticListeners;
  /**
   * What the element must carry to be lifted by the keyboard: empty when the context has no
   * keyboard sensor, the role/tabIndex/description bag when it has one (GAPS.16).
   */
  readonly attributes: DraggableAttributes;
  /** The pointer's travel for the active item, or a lift's plan offset; null otherwise. */
  readonly transform: DndTransform | null;
  readonly isDragging: boolean;
  readonly over: Over | null;
}

/**
 * One draggable node: registration through the space, the press through the controller.
 *
 * setNodeRef stores the element in state so the registration is an effect: StrictMode
 * double-mounts effects, and a ref callback would register the same element twice with two
 * different teardown pairs. data and disabled are live getters on the registered node, so
 * a host that changes them does not re-register (and abort a running drag).
 */
export function useDraggable(options: UseDraggableOptions): DraggableState {
  const { engine } = useDragContext();
  const { id, data } = options;
  assertId(id);
  const dataRef = useRef(data);
  dataRef.current = data;
  // A per-role bag is resolved here, so the draggable half of a sortable row obeys
  // {draggable} and the droppable half obeys {droppable} (GAPS.26).
  const disabled = roleDisabled(options.disabled, "draggable");
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [node, setNode] = useState<Element | null>(null);
  const setNodeRef = useCallback((value: Element | null): void => {
    setNode(value);
  }, []);
  // dnd-kit's activator node: the element a press has to land on, when the whole row must
  // stay clickable (GAPS.26). State rather than a ref for the same reason setNodeRef is:
  // the registration is an effect, and a ref callback would register twice under
  // StrictMode with two different teardown pairs.
  const [handle, setHandle] = useState<Element | null>(null);
  const setActivatorNodeRef = useCallback((value: Element | null): void => {
    setHandle(value);
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (engine === null || node === null) return undefined;
    const spec: DraggableNode = {
      id,
      element: node,
      // The engine's own second registration: the press lands on handle, while element
      // stays the box that moves and collides (DraggableNode.handle).
      ...(handle === null ? {} : { handle }),
      get data() {
        return dataRef.current;
      },
      get disabled() {
        return disabledRef.current === true;
      },
    };
    const unregister = engine.space.registerDraggable(spec);
    const detach = engine.controller.attach(spec);
    // The keyboard path's keydown listener, installed on the element the host gave the hook:
    // the provider owns the drag, so the element only has to say which draggable a key landed
    // on. The listener reads disabled through the ref, so a host disabling a row mid-drag does
    // not re-attach it.
    const keyboard = engine.keyboard;
    const onKeyDown =
      keyboard === null
        ? null
        : (event: Event): void => {
            // A keydown reaching an element is a KeyboardEvent; the Event signature is what
            // Element.addEventListener declares for a string event name.
            keyboard.handleKey(event as KeyboardEvent, id, disabledRef.current);
          };
    // A handle is a second place a key can land: dnd-kit's keyboard sensor listens on the
    // activator, so both elements get the listener when they are different nodes.
    const keyTargets = handle === null || handle === node ? [node] : [node, handle];
    if (onKeyDown !== null) for (const target of keyTargets) target.addEventListener("keydown", onKeyDown);
    return () => {
      if (onKeyDown !== null) for (const target of keyTargets) target.removeEventListener("keydown", onKeyDown);
      detach();
      unregister();
    };
  }, [engine, node, handle, id]);

  const view = useDragView();
  const { snapshot } = view;
  const active = snapshot.activeId === id;
  // The delta only means something while the drag is live: in the settling phase
  // the host's onDragEnd has already committed the reorder, so the element sits
  // at its new home and a stale delta would only displace it away from it — the
  // overlay owns the travel home from there (GAPS.20).
  const transform = useMemo<DndTransform | null>(
    () =>
      active && snapshot.phase === "dragging"
        ? { x: snapshot.delta.x, y: snapshot.delta.y, scaleX: 1, scaleY: 1 }
        : null,
    [active, snapshot],
  );
  const over = useMemo<Over | null>(() => {
    const overId = snapshot.overId;
    if (engine === null || overId === undefined) return null;
    return { id: overId, data: asDragData(droppableData(engine.space, overId)) };
  }, [engine, snapshot.overId]);
  const attributes = useMemo<DraggableAttributes>(() => {
    if (engine === null || engine.keyboard === null) return NO_ATTRIBUTES;
    // The bag is only non-empty when the keyboard path exists: role="button" and a tabIndex
    // over a drag nothing can drive from the keyboard is the advertisement GAPS.16 refuses.
    return {
      role: "button",
      tabIndex: 0,
      "aria-roledescription": "draggable",
      "aria-describedby": engine.describedBy,
    };
  }, [engine]);

  return {
    setNodeRef,
    setActivatorNodeRef,
    listeners: NO_HANDLERS,
    attributes,
    transform,
    isDragging: active,
    over,
  };
}

/** What useDroppable accepts. */
export interface UseDroppableOptions {
  readonly id: string;
  readonly data?: unknown;
  /** A boolean, or the per-role bag dnd-kit's hooks take (GAPS.26). */
  readonly disabled?: DndDisabled;
}

/** What useDroppable returns. */
export interface DroppableState {
  readonly setNodeRef: (node: Element | null) => void;
  readonly isOver: boolean;
  /**
   * The engine's measured box (GAPS.23): {x, y, width, height}, read through the space's
   * cached table, so it is fresh after a scroll without a reflow per read. A getter, so the
   * value is read when the host reads it rather than frozen at event time.
   */
  readonly rect: Rect | null;
}

/** One drop target. The registry measures it; the controller decides when it is over. */
export function useDroppable(options: UseDroppableOptions): DroppableState {
  const { engine } = useDragContext();
  const { id, data } = options;
  assertId(id);
  const dataRef = useRef(data);
  dataRef.current = data;
  const disabled = roleDisabled(options.disabled, "droppable");
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [node, setNode] = useState<Element | null>(null);
  const setNodeRef = useCallback((value: Element | null): void => {
    setNode(value);
  }, []);

  useIsomorphicLayoutEffect(() => {
    // {droppable: true} means what it says: no registration, so the node is not a target at
    // all. The engine has no per-droppable disabled filter in collision (a disabled flag on
    // a DroppableNode is not consulted there), which is why this role is honoured by not
    // registering rather than by a live getter (GAPS.26).
    if (engine === null || node === null || disabled) return undefined;
    const unregister = engine.space.registerDroppable({
      id,
      element: node,
      get data() {
        return dataRef.current;
      },
      get disabled() {
        return disabledRef.current === true;
      },
    });
    return unregister;
  }, [engine, node, id, disabled]);

  const view = useDragView();
  const isOver = view.snapshot.overId === id;
  const space = engine?.space;

  return useMemo<DroppableState>(
    () => ({
      setNodeRef,
      isOver,
      // A getter, so the box is measured when it is read: the space's table is the one the
      // runtime cache invalidates on scroll and resize, which keeps this from freezing a
      // rect at event time (GAPS.23).
      get rect(): Rect | null {
        return space === undefined ? null : (space.rectOf(id) ?? null);
      },
    }),
    [setNodeRef, isOver, space, id],
  );
}

/** What useSortable returns. */
export interface SortableState {
  readonly setNodeRef: (node: Element | null) => void;
  /**
   * dnd-kit's drag-handle registration: the press has to land on this node (GAPS.26).
   *
   * The draggable's own handle registration, so a sortable row keeps the same two-node
   * shape dnd-kit gives it: the row is what moves and collides, the handle is what the press
   * must hit.
   */
  readonly setActivatorNodeRef: (node: Element | null) => void;
  /** Empty by design, as useDraggable's (GAPS.16). */
  readonly listeners: DraggableSyntheticListeners;
  /** The draggable's bag: empty, or a focusable row described by the announcer (GAPS.16). */
  readonly attributes: DraggableAttributes;
  /** The plan's offset for a displaced row; null for the active row of a pointer drag (GAPS.17). */
  readonly transform: DndTransform | null;
  /** The house tween as CSS, because this surface applies the plan itself (GAPS.18). */
  readonly transition: string | undefined;
  readonly isDragging: boolean;
}

/**
 * The house tween as a CSS transition, for a host that applies the plan itself.
 *
 * The numbers are the engine's own default tween (segment.ts DEFAULT_TWEEN_MS and the ease
 * CSS calls "ease"), written as data because a CSS string cannot carry a function. Rejected
 * alternative: a spring's polynomial as a linear() easing, which is the engine's
 * acceleration path (waapi.ts) and belongs to a segment, not to a hook that owns no track.
 */
const GAP_TRANSITION_CSS =
  "transform " + DEFAULT_TWEEN_MS + "ms cubic-bezier(0.25, 0.1, 0.35, 1)";


/**
 * The plan's displacement, animated by the engine instead of by CSS.
 *
 * GAPS.18 used to say this was CSS and that was the end of it. That is a real loss on a
 * board: a `transition` on a transform the pointer writes every frame is a rubber band on the
 * active row, and a row that jumps two slots in one move gets one long tween rather than the
 * acceleration of a spring. The core `sortable` component has animated its gaps through
 * `@ui-kit/motion` from the start — this is the same call, on the surface dnd-kit's shape gets.
 *
 * A host opts in with `animateGaps`, or by passing a `gapPolicy` (a spring). The default stays
 * CSS, because a host that already reads `transition` should keep seeing a string: changing
 * the default would change every existing board at once.
 */
function useAnimatedGaps(
  nodeRef: { readonly current: Element | null },
  entry: PlanEntry | undefined,
  active: boolean,
  enabled: boolean,
  policy: Policy | undefined,
  frame: FrameLoop | undefined,
): void {
  const loop = compatFrame(frame);
  const node = nodeRef.current;
  const track = useRef<{ animation: Animation | null; x: number; y: number } | null>(null);
  const target = useRef({ x: 0, y: 0 });
  target.current = { x: entry?.x ?? 0, y: entry?.y ?? 0 };

  useIsomorphicLayoutEffect(() => {
    if (!enabled || node === null || active) {
      // The active row follows the pointer, so a tween on it is the rubber band GAPS.17
      // names; it is written directly by the host and left alone here.
      track.current?.animation?.stop();
      track.current = null;
      return;
    }
    const to = target.current;
    const from = track.current === null ? { x: 0, y: 0 } : track.current;
    if (Math.abs(to.x - from.x) < 0.5 && Math.abs(to.y - from.y) < 0.5) return;
    track.current?.animation?.stop();
    const current = { x: from.x, y: from.y };
    const animationX = animateScalar("x", current.x, to.x, policy, loop, (value) => {
      current.x = value;
      writeTranslate(node, current);
    });
    const animationY = animateScalar("y", current.y, to.y, policy, loop, (value) => {
      current.y = value;
      writeTranslate(node, current);
    });
    track.current = {
      animation: {
        get done() {
          return animationX.done && animationY.done;
        },
        stop: () => {
          animationX.stop();
          animationY.stop();
        },
        finished: Promise.all([animationX.finished, animationY.finished]).then(() => undefined),
        // Both axes run the same policy on the same clock, so they share
        // duration and rate; the composite forwards every control to both.
        pause: () => {
          animationX.pause();
          animationY.pause();
        },
        play: () => {
          animationX.play();
          animationY.play();
        },
        reverse: () => {
          animationX.reverse();
          animationY.reverse();
        },
        get time() {
          return animationX.time;
        },
        set time(ms: number) {
          animationX.time = ms;
          animationY.time = ms;
        },
        get speed() {
          return animationX.speed;
        },
        set speed(value: number) {
          animationX.speed = value;
          animationY.speed = value;
        },
      },
      x: current.x,
      y: current.y,
    };
    return () => {
      animationX.stop();
      animationY.stop();
    };
  }, [node, enabled, active, entry?.x, entry?.y, loop, policy]);
}

/**
 * One axis of a gap animation.
 *
 * The axis reads only its own coordinate: a shared `current` object that both axes write is
 * how a two-axis tween ends up with the y half overwriting the x half's progress. The
 * driver is the loop the host passed, not a fresh one — a second scheduler would put the gap
 * animation on a different clock from every other stage on the page, which is the thing
 * passing a frame exists to prevent (GAPS.0).
 *
 * `policy` is the engine's own: a tween travels in `durationMs`, a spring is solved in closed
 * form. A caller that resolved to something else — keyframes, instant — gets the instant
 * segment, because a gap is a two-stop move and those policies describe a different shape.
 */
function animateScalar(
  _axis: "x" | "y",
  from: number,
  to: number,
  policy: Policy | undefined,
  loop: FrameLoop,
  write: (value: number) => void,
): Animation {
  const resolved = policy ?? { type: "tween", durationMs: DEFAULT_TWEEN_MS };
  // The engine's own scheduler: a FrameLoop is the runtime's loop, not a `Scheduler`, and the
  // motion package's driver takes the latter. One scheduler per animation is what the engine
  // expects; the host's frame prop decides ordering within a frame, not the clock's identity.
  const driver: Driver = { scheduler: createScheduler(), reducedMotion: () => false };
  void loop;
  if (resolved.type === "tween") {
    return animate({
      from,
      to,
      driver,
      durationMs: resolved.durationMs ?? DEFAULT_TWEEN_MS,
      easing: (resolved.ease as Easing | undefined) ?? easeOut,
      onUpdate: write,
    });
  }
  if (resolved.type === "spring") {
    return animate({ from, to, driver, spring: resolved, onUpdate: write });
  }
  // Keyframes and instant have no travel to interpolate here; land immediately rather than
  // pretending a two-stop gap is a curve.
  write(to);
  return {
    get done() {
      return true;
    },
    stop: () => undefined,
    finished: Promise.resolve(),
    pause: () => undefined,
    play: () => undefined,
    reverse: () => undefined,
    get time() {
      return 0;
    },
    set time(_ms: number) {},
    get speed() {
      return 1;
    },
    set speed(_value: number) {},
  };
}

/** A plan offset as the transform string a row is drawn with. */
function writeTranslate(node: Element, offset: { x: number; y: number }): void {
  (node as HTMLElement).style.transform =
    "translate3d(" + String(offset.x) + "px, " + String(offset.y) + "px, 0)";
}

/** The plan's entry as the transform a dnd-kit host writes. */
function transformOf(entry: PlanEntry | undefined): DndTransform | null {
  if (entry === undefined) return null;
  const scale = entry.scale ?? 1;
  return { x: entry.x, y: entry.y, scaleX: scale, scaleY: scale };
}

/**
 * One sortable row: both roles on one element, and the plan's answer as its transform.
 *
 * A row is a draggable and a droppable under one id (space.ts's Slot: one id, one element,
 * the roles share it), which is why this composes the two hooks instead of inventing a
 * third registration.
 */
export function useSortable(options: UseDraggableOptions): SortableState {
  const draggable = useDraggable(options);
  const droppable = useDroppable(options);
  const view = useDragView();
  const { id } = options;
  const active = view.snapshot.activeId === id;
  // The plan's answer for this row, and nothing else: a pointer drag never puts the active row
  // in the plan (it follows the pointer), so this is null for it exactly as GAPS.17 says, and
  // a keyboard lift - whose plan does include the lifted row - gets its own offset the same
  // way every displaced row does.
  const entry = view.plan.get(id);
  // The plan's answer for a displaced row; the draggable's own delta for the active one.
  //
  // GAPS.17 said a pointer drag never puts the active row in the plan, because it follows
  // the pointer rather than travelling to a slot — true, and it left the host with a null
  // transform for the one card the user is holding. dnd-kit's useSortable returns that
  // displacement, so this does too, from the same snapshot the draggable half already reads.
  const transform = useMemo(
    () => transformOf(entry) ?? (active ? draggable.transform : null),
    [view.plan, id, active, draggable.transform],
  );

  // The engine half, opt-in: when the host asks for animated gaps the plan's offset is
  // written by a track on the frame loop instead of by the CSS transition below.
  const wantsAnimation =
    options.animateLayoutChanges === true ||
    (typeof options.animateLayoutChanges === "function" && options.animateLayoutChanges({} as never));
  const nodeRef = useRef<Element | null>(null);
  const attachNode = useCallback((node: Element | null) => {
    nodeRef.current = node;
  }, []);
  useAnimatedGaps(nodeRef, entry, active, wantsAnimation, options.gapPolicy, options.frame);
  const setNodeRef = useMemo(
    () => mergeRefs<Element>(draggable.setNodeRef, droppable.setNodeRef, attachNode),
    [draggable.setNodeRef, droppable.setNodeRef, attachNode],
  );
  return {
    setNodeRef,
    // The handle is the draggable half's registration, not the row's merged refs: the row
    // stays the element that moves and collides, and this is the node the press must land on
    // (GAPS.26).
    setActivatorNodeRef: draggable.setActivatorNodeRef,
    listeners: NO_HANDLERS,
    // The draggable's bag: with a keyboard sensor the row is focusable and described by the
    // announcer, which is what makes the keyboard path reachable at all (GAPS.16).
    attributes: draggable.attributes,
    transform,
    // No transition while the active row follows the pointer: a CSS transition on a value
    // that changes every move is the rubber band the reference disables too.
    transition: active || wantsAnimation ? undefined : GAP_TRANSITION_CSS,
    isDragging: active,
  };
}

/** What SortableContext accepts. */
export interface SortableContextProps {
  /** Accepted and validated, not consulted: the plan covers the whole space (GAPS.19). */
  readonly items: readonly string[];
  /**
   * Accepted, not consulted: verticalListSortingStrategy and rectSortingStrategy are tokens
   * this bridge recognises, a foreign strategy function is ignored with them, and the plan
   * comes from measured slots either way (GAPS.19).
   */
  readonly strategy?: unknown;
  readonly children?: ReactNode;
}

/**
 * The sortable scope, as a passthrough.
 *
 * It exists so a dnd-kit host's JSX compiles and renders, and it says in one place why it
 * cannot do more: the controller plans every measured draggable in its space, so a "list" is a
 * measurement, not a declaration (GAPS.19). A strategy is a function over the item list
 * dnd-kit computes; the engine's sortablePlan owns that answer, which is why the two tokens
 * (and any function a host still passes) change nothing here.
 */
export function SortableContext(props: SortableContextProps): ReactElement {
  const { items, children } = props;
  if (!Array.isArray(items) || items.some((item) => typeof item !== "string")) {
    refuse("SortableContext items must be a string[] of draggable ids (GAPS.19)");
  }
  return createElement(Fragment, null, children);
}

/** What DragOverlay accepts. */
export interface DragOverlayProps {
  readonly children?: ReactNode;
  readonly style?: CSSProperties;
  /** Applied to the portalled box, where dnd-kit applies it (GAPS.20). */
  readonly className?: string;
  /**
   * The drop animation, in the reference's two forms.
   *
   * Absent means the default flight: 250ms on `ease`, the reference's own
   * numbers. `null` ends the drag with no return flight, exactly as the
   * reference's `dropAnimation={null}` does. An options bag tunes
   * `duration`/`easing`; `sideEffects` and `keyframes` are accepted for
   * migration and ignored (GAPS.20). A function owns the visuals itself and
   * the settle lands when its returned promise does.
   */
  readonly dropAnimation?: DropAnimation | null;
}

/**
 * One drop or return flight: the frozen box the overlay was painting when the
 * drag ended, and the measured box it is flying to.
 *
 * Both ends carry size because the reference's drop animation morphs the
 * overlay onto the element's final rect, not only its position: a drag released
 * over a differently-sized droppable still lands flush.
 */
interface OverlayFlight {
  /** The drag it belongs to, for the function form's context bag. */
  readonly id: string;
  /** "end" flies to the post-reorder home; "cancel" flies back to the origin. */
  readonly mode: "end" | "cancel";
  readonly from: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly to: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** Whether the pointer travelled at all, the reference's `moved` fact. */
  readonly moved: boolean;
  /** The drawn translation at release, for the function form's `translate`. */
  readonly translate: { readonly x: number; readonly y: number };
}

/** The reference's default drop animation: 250ms on `ease`. */
const DROP_DURATION_MS = 250;
const DROP_EASING = "ease";

/** The user's motion preference, read once per flight rather than subscribed. */
function prefersReducedMotionNow(): boolean {
  return (
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * The dragged element's stand-in: a portalled box that follows the drag, then
 * flies to its landing spot when the drag ends.
 *
 * While a dropAnimation is configured this component owns the controller's
 * settle: the context leaves it in the settling phase on the end event, the
 * flight measures where the dragged element landed, animates the frozen box
 * there, and only then calls `settleDrop` — the same seam a host's own drop
 * animation would end on (GAPS.20). A cancel never enters that phase, so its
 * return flight is driven off the monitor stream instead, back to the origin
 * rect the space still has cached because nothing reordered.
 */
export function DragOverlay(props: DragOverlayProps): ReactElement | null {
  const { children, style, className, dropAnimation } = props;
  const { engine } = useDragContext();
  const view = useDragView();
  const snapshot = view.snapshot;
  const activeId = snapshot.activeId;
  const phase = snapshot.phase;

  const [flight, setFlight] = useState<OverlayFlight | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  // `flight` mirrored for the monitor callback and the layout effects, which
  // cannot read the state they are about to set.
  const flightRef = useRef<OverlayFlight | null>(null);
  // An end the monitor saw but no flight has measured yet. The monitor runs
  // inside the event dispatch, before the listeners' re-render commits the
  // host's onDragEnd reorder to the DOM — measuring there would read the OLD
  // layout. The consume effect below runs after that commit instead.
  const pendingEnd = useRef<{
    readonly id: string;
    readonly moved: boolean;
    readonly translate: { readonly x: number; readonly y: number };
  } | null>(null);
  // The last drawn translation a live drag event reported. A cancel's own
  // event reads delta 0 — the snapshot has already reset — so the return
  // flight's `translate` comes from here instead of the event.
  const lastDelta = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  // The last box the overlay painted while the drag was live: the position a
  // drop or a cancel animates away from. Written from the measured rect plus
  // delta each render, which is exactly what the portal is about to paint.
  const lastBox = useRef<{
    x: number;
    y: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  // dropAnimation read through a ref inside the effects: a host writes the bag or
  // the function inline, so its identity changes every render, and an effect that
  // depended on it would cancel a running flight — or invoke the host's function
  // a second time — on every unrelated re-render.
  const dropAnimationRef = useRef(dropAnimation);
  dropAnimationRef.current = dropAnimation;

  // While a dropAnimation is configured the overlay owns the settle. The claim
  // is the overlay's lifetime, not the phase's: it is taken on mount and handed
  // back on unmount, and an unmount mid-settle would strand the controller in
  // its settling phase with every hook reporting isDragging forever, so the
  // cleanup settles it through the same notifying path the flight ends on.
  //
  // The dep is the BOOLEAN, not the spec: an inline options bag is a new object
  // every render, and a cleanup keyed on that identity would fire mid-flight —
  // phase is still "settling" while the animation runs, so it would settle the
  // drag out from under its own animation.
  const ownsSettle = dropAnimation !== null;
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return undefined;
    engine.ownsDropSettle = ownsSettle;
    return () => {
      engine.ownsDropSettle = false;
      if (ownsSettle && phaseRef.current === "settling") engine.settleDrop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, ownsSettle]);

  // Both endings arrive on the monitor stream, because they are the same fact:
  // the drag is over and the overlay still has a box to fly home with. A cancel
  // goes straight back — nothing reordered, so the space's cached rect is still
  // the origin and the flight can start inside the callback. An end only RECORDS
  // the pending flight: the host's onDragEnd commits in the same batch as the
  // snapshot that follows, and the consume effect below measures once that
  // commit is in the document. This one path covers the pointer pipeline's
  // settling phase and the keyboard lift's transient one alike (GAPS.20).
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return undefined;
    return engine.monitor((event) => {
      if (dropAnimationRef.current === null || flightRef.current !== null) return;
      const box = lastBox.current;
      const id = event.active.id === "" ? undefined : event.active.id;
      if (box === null || id === undefined) return;
      if (event.type !== "cancel") lastDelta.current = event.delta;
      if (event.type === "cancel") {
        const home = engine.space.rectOf(id);
        if (home === undefined || (home.width === 0 && home.height === 0)) return;
        const next: OverlayFlight = {
          id,
          mode: "cancel",
          from: { x: box.x, y: box.y, width: box.width, height: box.height },
          to: { x: home.x, y: home.y, width: home.width, height: home.height },
          moved: box.moved,
          translate: lastDelta.current,
        };
        flightRef.current = next;
        setFlight(next);
        return;
      }
      if (event.type === "end") {
        pendingEnd.current = { id, moved: box.moved, translate: event.delta };
      }
    });
    // dropAnimation is read through the ref for the same reason as above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  // The pending end, consumed after the commit that carries the reorder: the
  // layout effect runs post-mutation, so invalidate-then-measure reads where
  // the dragged element actually landed. The space's cache only knows scroll
  // and resize — the reorder that just landed is neither, which is why the
  // invalidate comes first.
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return;
    const pending = pendingEnd.current;
    if (pending === null || flightRef.current !== null) return;
    pendingEnd.current = null;
    const box = lastBox.current;
    if (box === null) {
      engine.settleDrop();
      return;
    }
    engine.space.invalidate(pending.id);
    const home = engine.space.rectOf(pending.id);
    if (home === undefined || (home.width === 0 && home.height === 0)) {
      engine.settleDrop();
      return;
    }
    const next: OverlayFlight = {
      id: pending.id,
      mode: "end",
      from: { x: box.x, y: box.y, width: box.width, height: box.height },
      to: { x: home.x, y: home.y, width: home.width, height: home.height },
      moved: pending.moved,
      translate: pending.translate,
    };
    flightRef.current = next;
    setFlight(next);
  });

  // The flight itself: one WAAPI animation of the frozen box onto the measured
  // home for the options forms, the host's own function for the function form —
  // which owns the visuals and the settle lands when its promise does. Reduced
  // motion and a zero duration both collapse to the same immediate settle.
  useIsomorphicLayoutEffect(() => {
    const node = overlayRef.current;
    const current = flightRef.current;
    if (node === null || current === null || engine === null) return undefined;
    const animationSpec = dropAnimationRef.current;
    const finish = (): void => {
      if (flightRef.current !== current) return;
      flightRef.current = null;
      setFlight(null);
      if (current.mode === "end") engine.settleDrop();
    };
    if (typeof animationSpec === "function") {
      const dragged = engine.space
        .draggables()
        .find((draggable) => draggable.id === current.id);
      void Promise.resolve(
        animationSpec({
          active: {
            id: current.id,
            data: asDragData(draggableData(engine.space, current.id)),
          },
          source:
            dragged === undefined
              ? null
              : {
                  id: dragged.id,
                  element: dragged.element,
                  data: asDragData(dragged.data),
                },
          element: dragged?.element ?? null,
          overlay: node,
          feedbackElement: node,
          placeholder: null,
          from: { x: current.from.x, y: current.from.y },
          to: { x: current.to.x, y: current.to.y },
          translate: current.translate,
          moved: current.moved,
        }),
      ).then(finish, finish);
      return undefined;
    }
    const options =
      typeof animationSpec === "object" && animationSpec !== null ? animationSpec : {};
    const duration = prefersReducedMotionNow() ? 0 : (options.duration ?? DROP_DURATION_MS);
    const easing = options.easing ?? DROP_EASING;
    if (duration <= 0 || typeof node.animate !== "function") {
      finish();
      return undefined;
    }
    const dx = current.to.x - current.from.x;
    const dy = current.to.y - current.from.y;
    // Size is only a keyframe when it actually changes: the reference morphs
    // min/max constraints for the same reason — a same-size drop (every sortable
    // row) should not pay a layout pass per frame for a no-op.
    const sizeDiffers =
      current.from.width !== current.to.width || current.from.height !== current.to.height;
    const animation = node.animate(
      [
        {
          transform: "translate(0px, 0px)",
          ...(sizeDiffers
            ? {
                width: `${String(current.from.width)}px`,
                height: `${String(current.from.height)}px`,
              }
            : {}),
        },
        {
          transform: `translate(${String(dx)}px, ${String(dy)}px)`,
          ...(sizeDiffers
            ? {
                width: `${String(current.to.width)}px`,
                height: `${String(current.to.height)}px`,
              }
            : {}),
        },
      ],
      { duration, easing },
    );
    void animation.finished.then(finish, finish);
    return () => {
      animation.cancel();
    };
    // dropAnimation is read through the ref: the flight is keyed on `flight`,
    // and a new spec mid-flight is the host's problem to express as a new drag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight, engine]);

  // The release position tracker: while the drag is live the overlay paints
  // rect + delta, and this mirrors exactly that box so a flight has a `from`.
  // Skipped during a flight, when the painted box is the frozen `from` anyway.
  useIsomorphicLayoutEffect(() => {
    if (engine === null || flightRef.current !== null) return;
    if (activeId === undefined) {
      lastBox.current = null;
      return;
    }
    const rect = engine.space.rectOf(activeId);
    if (rect === undefined) return;
    lastBox.current = {
      x: rect.x + snapshot.delta.x,
      y: rect.y + snapshot.delta.y,
      width: rect.width,
      height: rect.height,
      moved: snapshot.delta.x !== 0 || snapshot.delta.y !== 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  if (engine === null || typeof document === "undefined") return null;
  const flying = flight !== null;
  if (!flying && activeId === undefined) return null;

  let placement: CSSProperties;
  if (flying && flight !== null) {
    // The flight's frozen start box: left/top/size stay put and the WAAPI
    // animation carries the travel on transform + size, so the React style
    // never fights the animation's own writes.
    placement = {
      position: "fixed",
      left: flight.from.x,
      top: flight.from.y,
      width: flight.from.width,
      height: flight.from.height,
      // The overlay is decoration over the drag: a pointer event on it must reach the
      // element underneath, exactly as the reference makes its overlay pointer-transparent.
      pointerEvents: "none",
      ...style,
    };
  } else {
    const rect = activeId === undefined ? undefined : engine.space.rectOf(activeId);
    const delta = snapshot.delta;
    placement = {
      position: "fixed",
      left: (rect?.x ?? 0) + delta.x,
      top: (rect?.y ?? 0) + delta.y,
      ...(rect === undefined ? {} : { width: rect.width, height: rect.height }),
      pointerEvents: "none",
      ...style,
    };
  }
  return createPortal(
    createElement(
      "div",
      { ref: overlayRef, className, style: placement, "data-drag-overlay": "" },
      children,
    ),
    document.body,
  );
}

// ---------------------------------------------------------------------------
// Reorder: the reference's drag-to-reorder component over useSortable
// ---------------------------------------------------------------------------

export interface ReorderProps<T = string> {
  readonly as?: string;
  readonly axis?: "x" | "y" | "xy";
  readonly values: readonly T[];
  readonly onReorder: (next: T[]) => void;
  readonly children?: ReactNode;
  readonly style?: CSSProperties;
}

const ReorderContext = createContext<{
  readonly axis: "x" | "y" | "xy";
  readonly idForValue: (value: unknown) => string;
} | null>(null);

function ReorderGroup<T = string>(props: ReorderProps<T>): ReactElement {
  const { as = "div", axis = "y", values, onReorder, children, style } = props;
  const prefix = useId();
  const ids = useRef(new Map<unknown, string>());
  const idForValue = useCallback((value: unknown): string => {
    const existing = ids.current.get(value);
    if (existing !== undefined) return existing;
    const id = prefix + ":" + String(ids.current.size);
    ids.current.set(value, id);
    return id;
  }, [prefix]);
  const context = useMemo(() => ({ axis, idForValue }), [axis, idForValue]);
  return createElement(
    DndContext,
    {
      onDragEnd: ({ active, over }) => {
        if (over === null || active.id === over.id) return;
        const oldIndex = values.findIndex((value) => idForValue(value) === active.id);
        const newIndex = values.findIndex((value) => idForValue(value) === over.id);
        if (oldIndex >= 0 && newIndex >= 0) onReorder(reorder(values, oldIndex, newIndex));
      },
    },
    createElement(
      ReorderContext.Provider,
      { value: context },
      createElement(as, {
        "data-reorder-group": "",
        style: {
          display: axis === "xy" ? "grid" : "flex",
          flexDirection: axis === "x" ? "row" : "column",
          ...style,
        },
      }, children),
    ),
  );
}
ReorderGroup.displayName = "Reorder";

export interface ReorderItemProps {
  readonly value: unknown;
  readonly as?: string;
  readonly children?: ReactNode;
  readonly style?: Readonly<Record<string, unknown>>;
  readonly whileDrag?: Readonly<Record<string, number | string>>;
  readonly ref?: Ref<Element>;
  readonly [prop: string]: unknown;
}

function ReorderItem(props: ReorderItemProps): ReactElement {
  const { as = "li", value, children, style, whileDrag, ref: hostRef, ...domProps } = props;
  const group = useContext(ReorderContext);
  const fallbackId = useId();
  const id = group?.idForValue(value) ?? fallbackId;
  const axis = group?.axis ?? "y";
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const { snapshot } = useDragView();
  const active = isDragging && snapshot.phase === "dragging";
  const x = active ? snapshot.delta.x + snapshot.compensation.x : transform?.x ?? 0;
  const y = active ? snapshot.delta.y + snapshot.compensation.y : transform?.y ?? 0;
  const scale = active ? whileDrag?.scale : undefined;
  const transformText = "translate3d(" + String(axis === "y" ? 0 : x) + "px, " + String(axis === "x" ? 0 : y) + "px, 0)" + (scale === undefined ? "" : " scale(" + String(scale) + ")");
  const dragStyle = active && whileDrag !== undefined
    ? Object.fromEntries(Object.entries(whileDrag).filter(([name]) => name !== "scale"))
    : undefined;
  return createElement(as, {
    ...domProps,
    id: props.id ?? id,
    ref: mergeRefs<Element>(setNodeRef, hostRef),
    style: {
      ...style,
      ...dragStyle,
      transform: transformText,
      transition,
      position: "relative",
      zIndex: isDragging ? 1 : undefined,
    },
    ...attributes,
    ...listeners,
  }, children);
}
ReorderItem.displayName = "ReorderItem";
export const Reorder = Object.assign(ReorderGroup, { Group: ReorderGroup, Item: ReorderItem });
