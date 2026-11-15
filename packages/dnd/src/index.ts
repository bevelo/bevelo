// Public surface of @ui-kit/dnd. Everything a consumer may use is listed here;
// anything not exported is private to the package. The pure modules (geometry,
// collision, sensors, sortable, autoscroll, session) have no DOM in them, and
// dom.ts is the only file that touches the document.

export type { Edge, ClosestEdgeOptions, Collision, CollisionCandidate, CollisionInput, Strategy } from "./collision";
export {
  closestCenter,
  closestCorners,
  closestEdge,
  composeStrategies,
  nearestEdge,
  pointerWithin,
  rectIntersection,
} from "./collision";

export type { Clock } from "./clock";
export { systemClock } from "./clock";

export type { Point, Rect, Size } from "./geometry";
export {
  center,
  clampPoint,
  distanceBetween,
  expandRect,
  intersection,
  intersectionArea,
  rectContains,
  translateRect,
} from "./geometry";

export type { AutoscrollInput } from "./autoscroll";
export { computeAutoscroll } from "./autoscroll";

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
  PointerSensorEvent,
  PointerSensorOptions,
  PointerSensorState,
  PressedPointerState,
  SensorReducer,
  SensorResult,
} from "./sensors";
export { createKeyboardSensor, createPointerSensor } from "./sensors";

export type {
  DragContext,
  DragPhase,
  DragSession,
  DragSessionOptions,
  DragState,
} from "./session";
export { createDragSession } from "./session";

export type { DragItem, Orientation } from "./sortable";
export { applySort, sortableStrategy } from "./sortable";

export type { DraggedPreview, DraggedPreviewOptions, MeasuredSource } from "./dom";
export { announceDrag, draggedPreview, measureRects, observeRects } from "./dom";

// dnd.modifiers: a pure rect transform applied to the proposed position before the
// session resolves a target, so collision, sortable order and preview all agree.
export type { Modifier, ModifierFrame, ModifierSensorSet, ModifierState } from "./modifiers";
export {
  applyModifiers,
  axisLock,
  restrictTo,
  restrictToWindow,
  snapToGrid,
  withModifiers,
} from "./modifiers";

// dnd.multi-container: which container a point is in, where the item would land in
// it, and the board state that results. The session stays container-agnostic.
export type { Axis, BoardMove, BoardState, Container, Insertion, ItemRect } from "./multi-container";
export {
  applyBoardMove,
  containerAt,
  insertionFor,
  moveAcrossContainers,
} from "./multi-container";


// dnd.gestures: what a pointer did — tap, long-press, swipe, drag or pinch — from
// events whose timestamps the caller supplies. The recogniser never reads a clock.
export type {
  GestureEvent,
  GestureKind,
  GestureOptions,
  GestureRecognizer,
  GestureResult,
  SwipeDirection,
} from "./gestures";
export { createGestureRecognizer, recognize } from "./gestures";

// dnd.reorder: the permutation a one-item move produces, the centre-to-centre
// offsets that animate it, and the midpoint slot a point drops into. Pure
// rectangles and indices, so a list can render a move without a drag session.
export type { ReorderMove, ReorderOffset } from "./reorder";
export { dropIndexAt, moveWithin, reorder } from "./reorder";

// dnd.spatial: arrow keys as "the candidate in that direction", for boards and
// maps where document order is not the visual order. Directions are physical;
// spatialMove takes the reading-direction swap, because that is a policy call.
export type {
  Direction,
  NearestInDirectionOptions,
  SpatialCandidate,
  SpatialMoveOptions,
} from "./spatial";
export { nearestInDirection, spatialMove } from "./spatial";

