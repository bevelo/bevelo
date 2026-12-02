// Public surface of @bevelo/dnd. Everything a consumer may use is listed here;
// anything not exported is private to the package. The pure modules (geometry,
// collision, sensors, sortable, reorder, spatial, modifiers, autoscroll, session,
// gestures) have no DOM in them; dom.ts and live/ are the parts that touch the
// document.
//
// Stability: the pure layer that decides where things go (geometry, collision,
// spatial, sensors, modifiers, sortable, reorder, multi-container, transform) is
// @stable and follows semver. The session, gestures, autoscroll, the DOM binding
// and the live controller are @experimental and may change in any minor release.

export type {
  Edge,
  ClosestEdgeOptions,
  Collision,
  CollisionCandidate,
  CollisionInput,
  SpatialIndex,
  Strategy,
} from "./pure/collision";
export {
  closestCenter,
  closestCorners,
  closestEdge,
  composeStrategies,
  createSpatialIndex,
  nearestEdge,
  pointerWithin,
  rectIntersection,
  withHysteresis,
} from "./pure/collision";

export type { Clock } from "./pure/clock";
export { systemClock } from "./pure/clock";

export type { Point, Rect, Size } from "./pure/geometry";
export {
  center,
  clampPoint,
  distanceBetween,
  expandRect,
  intersection,
  intersectionArea,
  rectContains,
  translateRect,
} from "./pure/geometry";

export type { AutoscrollInput } from "./pure/autoscroll";
export { computeAutoscroll } from "./pure/autoscroll";

export type {
  ActiveKeyboardState,
  ActivePointerState,
  CancelReason,
  DragEvent,
  IdleKeyboardState,
  IdlePointerState,
  KeyboardSensorEvent,
  KeyboardSensorOptions,
  KeyboardSensorState,
  DragInputActivation,
  DragInputSensor,
  DragInputSensorEvent,
  DragInputSensorOptions,
  DragInputSensorState,
  PointerSensorEvent,
  PointerSensorOptions,
  PointerSensorState,
  PressedPointerState,
  SensorReducer,
  SensorResult,
} from "./pure/sensors";
export { createDragInputSensor, createKeyboardSensor, createPointerSensor } from "./pure/sensors";

export type {
  DragContext,
  SessionPhase,
  DragSession,
  DragSessionOptions,
  SessionState,
} from "./pure/session";
export { createDragSession } from "./pure/session";

export type {
  DragItem,
  Orientation,
  SortingInput,
  SortingStrategy,
  SortingTransform,
} from "./pure/sortable";
export {
  applyMultiSort,
  applySort,
  horizontalSortingStrategy,
  rectSortingStrategy,
  sortingStrategy,
  verticalSortingStrategy,
} from "./pure/sortable";

export type { AutoscrollBindingOptions, DraggedPreview, DraggedPreviewOptions, MeasuredSource } from "./live/dom-helpers";
export {
  announceDrag,
  startAutoscroll,
  draggedPreview,
  measureLayoutRects,
  measureRects,
  observeLayoutRects,
  observeRects,
} from "./live/dom-helpers";

// dnd.modifiers: a pure rect transform applied to the proposed position before the
// session resolves a target, so collision, sortable order and preview all agree.
export type { Modifier, ModifierFrame, ModifierSensorSet, ModifierState } from "./pure/modifiers";
export {
  applyModifiers,
  axisLock,
  restrictTo,
  restrictToWindow,
  snapToGrid,
  withModifiers,
} from "./pure/modifiers";

// dnd.multi-container: which container a point is in, where the item would land in
// it, and the board state that results. The session stays container-agnostic.
export type {
  Axis,
  BoardMove,
  BoardState,
  BoardTransferMachine,
  BoardTransferOptions,
  BoardTransferPhase,
  BoardTransferSnapshot,
  Container,
  Insertion,
  ItemRect,
} from "./pure/multi-container";
export {
  applyBoardMove,
  axisOf,
  containerAt,
  createBoardTransferMachine,
  insertionFor,
  moveAcrossContainers,
} from "./pure/multi-container";


// dnd.gestures: what a pointer did — tap, long-press, swipe, drag or pinch — from
// events whose timestamps the caller supplies. The recogniser never reads a clock.
export type {
  GestureEvent,
  GestureKind,
  GestureOptions,
  GestureRecognizer,
  GestureResult,
  SwipeDirection,
} from "./pure/gestures";
export { createGestureRecognizer, recognize } from "./pure/gestures";

// dnd.reorder: the permutation a one-item move produces, the centre-to-centre
// offsets that animate it, and the midpoint slot a point drops into. Pure
// rectangles and indices, so a list can render a move without a drag session.
export type { ReorderMove, ReorderOffset } from "./pure/reorder";
export { dropIndexAt, moveWithin, reorder } from "./pure/reorder";

// dnd.spatial: arrow keys as "the candidate in that direction", for boards and
// maps where document order is not the visual order. Directions are physical;
// spatialMove takes the reading-direction swap, because that is a policy call.
export type {
  Direction,
  NearestInDirectionOptions,
  SpatialCandidate,
  SpatialMoveOptions,
} from "./pure/spatial";
export { nearestInDirection, spatialMove } from "./pure/spatial";


// dnd.live: the DOM half. A registry of the nodes that exist, one controller per drag
// (pointer in, modifiers once, collision, order and plan out), and the plan that says how
// every item moves. The decisions stay in the pure modules above; this is the lifecycle.
export type {
  DragController,
  DragControllerOptions,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  DraggableNode,
  DroppableNode,
  Plan,
  PlanEntry,
  SortableOrientation,
} from "./live/types";
export { createDragSpace } from "./live/space";
export { createDragController } from "./live/controller";
export { sortablePlan, singlePlan } from "./live/plan";
export type { SortablePlanInput } from "./live/plan";

// Multi-select: one drag carrying a frozen selection, over the same controller.
export { createDragSelection } from "./live/multi";
export type { DragSelection, DragSelectionDrop, DragSelectionOptions } from "./live/multi";

// Two helpers a commit handler and a row's inline style reach for: the array move and
// the transform string.
export { arrayMove } from "./pure/reorder";
export { transformCss } from "./pure/transform";
export type { CssTransform } from "./pure/transform";
