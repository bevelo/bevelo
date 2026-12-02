// The direct-manipulation foundation's public surface. One module per question —
// the value a manipulated element carries (transform), how a drag is constrained
// (drag), how a box resizes (resize), how a grip is found (handles), how a thing
// turns (rotate), how two fingers move it (pinch), and how a gesture begins,
// commits or is cancelled (session) — so a component imports the behaviour it
// needs and each test stays about one decision.
//
// Nothing here touches a document, a window or a clock. A component reads the
// pointer once (`{ x: event.clientX, y: event.clientY }`) and hands the numbers
// to these functions; the pointer capture, the preview and the announcement belong
// to the engine (@bevelo/dnd) and the component, which is why there is no adapter
// file in this folder. A second DOM layer here would be the second engine the
// foundation plan forbids.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

export { centreOf, insetRect, isFinitePoint, isFiniteRect, snapTo } from "./geometry";
export type { Point, Rect, Size } from "./geometry";

export { dragDelta, dragPoint } from "./drag";
export type { DragAxis, DragConstraints } from "./drag";

export {
  DEFAULT_ROTATE_OFFSET,
  RESIZE_HANDLES,
  handleAt,
  handleEdges,
  handlePoint,
  handlePoints,
  handleSigns,
  isResizeHandle,
} from "./handles";
export type {
  HandleEdges,
  HandleHitOptions,
  HandleOptions,
  HandlePoint,
  HandlePosition,
  ResizeHandle,
} from "./handles";

export { contactPair, pinchGesture, pinchOf, pinchTransform } from "./pinch";
export type { Contact, ContactPair, Pinch, PinchGesture } from "./pinch";

export { resizeRect } from "./resize";
export type { ResizeLimits } from "./resize";

export {
  CONSTRAIN_STEP,
  FULL_TURN,
  angleOf,
  normaliseAngle,
  rotateAround,
  rotationFor,
  shortestDelta,
  snapAngle,
} from "./rotate";
export type { RotationOptions } from "./rotate";

export { DEFAULT_SLOP, idleSession, isManipulating, reduceSession, sessionValue } from "./session";
export type {
  ActiveSession,
  EndedSession,
  IdleSession,
  ManipulationEvent,
  ManipulationPhase,
  ManipulationSession,
  PendingSession,
  SessionOptions,
} from "./session";

export {
  IDENTITY_MATRIX,
  IDENTITY_TRANSFORM,
  applyMatrix,
  composeTransforms,
  invertMatrix,
  mapPoint,
  matrixOf,
  multiplyMatrices,
  transformAbout,
  transformOf,
} from "./transform";
export type { About, Matrix, Transform } from "./transform";

export { areaPoint } from "./area";
export type { AreaPoint, AreaRect } from "./area";

export {
  SWIPE_FLICK_VELOCITY,
  SWIPE_FULL_FRACTION,
  SWIPE_RUBBER,
  swipeIsFull,
  swipeKeySide,
  swipeOffset,
  swipeRelease,
  swipeSideForOffset,
} from "./swipe";
export type {
  SwipeDraft,
  SwipeOpen,
  SwipeRelease,
  SwipeReleaseInput,
  SwipeSide,
  SwipeState,
} from "./swipe";
