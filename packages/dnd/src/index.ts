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
