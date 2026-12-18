// Public surface of @bevelo/dnd. Everything a consumer may use is listed here;
// anything not exported is private to the package. Modules under pure/ have no DOM
// in them; live/ is the part that touches the document.
//
// Stability: spatial, sensors, reorder and transform are @stable and follow semver.
// The drag state, target projections, tree projection, apply helpers, announcements,
// gestures, measurement and the live coordinator are @experimental and may change in any
// minor release.

// dnd.state: the drag as data. One reducer advances it; shifts, the placeholder and
// the drop result are derived from it. Placements name keys.
export type {
  AnyPlugin,
  BoardZonesOptions,
  DragConfig,
  DragCancelReason,
  Dragging,
  DragInput,
  DragLayout,
  DragSource,
  DragState,
  EntityIdentity,
  EntityZoneRank,
  EntityZonesOptions,
  DragOutcome,
  Dropping,
  DropPolicy,
  DropResult,
  DropResultEntities,
  DropTarget,
  DropEdge,
  GapTarget,
  Hit,
  Carry,
  DragPlugin,
  InputKind,
  ItemHit,
  ItemTarget,
  ListZone,
  Modifiers,
  Outline,
  Operation,
  Placeholder,
  Placement,
  Proposal,
  Root,
  StepDirection,
  TargetFacts,
  TreeRules,
  TreeZone,
  Zone,
  ZoneBase,
  ZoneCollision,
} from "./pure/state";
export {
  boardZones,
  carrySelection,
  dragReducer,
  entityZones,
  hitTest,
  idle,
  isDragged,
  noModifiers,
  operationFor,
  operations,
  placeholderOf,
  resultOf,
  shiftOf,
  zoneFlags,
} from "./pure/state";

// dnd.entities: stable interaction identity and cross-surface zone priority.
// `entityZones` is exported above with the other state plugins.

// dnd.axis-overlap: overlap-first row/column reorder for table-like axes.
export type { AxisOverlapOptions } from "./pure/axis-overlap";
export { axisOverlap } from "./pure/axis-overlap";

// dnd.editor-blocks: editor block before/after, interior and lateral-wrap target intent.
export type { EditorBlocksOptions } from "./pure/editor-blocks";
export { editorBlocks } from "./pure/editor-blocks";

// dnd.lifecycle: start, update, end and settled as a projection of two states.
export type { DragLifecycleEvent, DragUpdateChanges } from "./pure/lifecycle";
export { dragTransitionEvent } from "./pure/lifecycle";

// dnd.tree: the parent, next sibling and depth a gap and horizontal travel project to.
export type { TreeProjection, TreeProjectionSource } from "./pure/tree";
export { outline, projectTree, subtreeEnd } from "./pure/tree";

// dnd.apply: a drop result applied to app data by key.
export type { ApplyOptions, TreeApplyOptions } from "./pure/apply";
export { applyBoardDrop, applyListDrop, applyTreeDrop } from "./pure/apply";

// dnd.a11y: live-region text from two states, and drag handle attributes.
export type { DragMessages, MessageContext } from "./pure/a11y";
export { announcement, defaultMessages, handleAttributes, keyboardInstructions } from "./pure/a11y";

// dnd.dom: the coordinator. Zones and items in; drags through the reducer; shifts, the
// preview and announcements out. Plugins add zones, operations, selection and autoscroll;
// a channel decides where shifts are written.
export type {
  AnyZoneSpec, Dnd, DndItemOptions, DndOptions, DndPlugin, DndPlugins, DndZone, DragChannel, DragChannelFactory, ItemsShape, LiveDrag,
  OperationsOf, Preview, PreviewStrategy, FlipSettleOptions, SettleContext, SettleDrop, SettleRun, SettleStrategy, SourceShape, TreeSpec,
  VirtualZonesOptions, ZoneSpec, ZoneSpecBase, ZoneSpecOf,
} from "./live/index";
export {
  autoscroll, clonePreview, createDnd, DRAG_HIDDEN, DRAG_X, DRAG_Y, expandAfter, flipSettle, inPlacePreview,
  observeZones, overlayPreview, selection, styleChannel, treeZones, varsChannel, virtualZones,
} from "./live/index";
export { monitorDrag } from "./live/monitor";

// dnd.flip: the spring drop animation, the one module that loads @bevelo/motion.
export { springSettle } from "./live/flip";

// dnd.animate-settle: the timed drop animation on the Web Animations API.
export type { AnimateSettleOptions } from "./live/animate-settle";
export { animateSettle } from "./live/animate-settle";

// dnd.sensors: pointer and keyboard press, hold and travel as pure reducers over facts
// whose timestamps come from an injected clock.
export type { Clock } from "./pure/clock";
export { systemClock } from "./pure/clock";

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

// dnd.measure: element boxes as plain data, once or kept fresh.
export type { MeasuredRect, MeasuredSource } from "./live/measure";
export { measureRects, observeRects } from "./live/measure";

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

// Two helpers a commit handler and a row's inline style reach for: the array move and
// the transform string.
export { arrayMove } from "./pure/reorder";
export { transformCss } from "./pure/transform";
export type { CssTransform } from "./pure/transform";
