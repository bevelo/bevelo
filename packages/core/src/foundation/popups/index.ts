// The popups foundation: the arithmetic under an anchored overlay, and the
// questions an overlay asks about the page it lives in.
//
// Six modules, one vocabulary. `axis` is the arithmetic both solvers share,
// `position` and `size` turn measured rectangles into a placement and a cap,
// `layers` is the order of what is open, `dismissal` decides what a gesture does
// to that order, and `focus-restore` decides where the keyboard goes when a
// popup closes. Everything here is a value in, a value out: no document, no
// clock, no hidden state, so a test can assert the awkward cases without a
// browser and a component can call it during a render.
//
// The defaults (`DEFAULT_OFFSET`, `DEFAULT_PADDING`, `DEFAULT_ARROW_PADDING`)
// are deliberately not published: the positioning engine already exports two of
// them, and a second public constant holding the same number is the drift this
// layer exists to remove.
//
// @stable

export {
  alignmentOffset,
  availableSpace,
  axisOf,
  clampAlong,
  crossAxisOf,
  extentOf,
  isVerticalSide,
  joinPlacement,
  oppositeSide,
  roomOn,
  sidePoint,
  splitPlacement,
  startOf,
} from "./axis";
export type { Axis, Point, RoomInput, SidePointInput } from "./axis";

export { solvePosition } from "./position";
export type {
  ArrowOffset,
  PositionResolution,
  PositionSolution,
  SolvePositionInput,
} from "./position";

export { solveSize } from "./size";
export type { SizeSolution, SizeStrategy, SolveSizeInput } from "./size";

export { createLayerStack, escapeOwner, inertMarkers, topLayer } from "./layers";
export type {
  LayerEntry,
  LayerHandle,
  LayerMarker,
  LayerPolicy,
  LayerStack,
} from "./layers";

export { acceptsDismissal, decideDismissal } from "./dismissal";
export type {
  DismissalRequest,
  DismissalVerdict,
  DismissKind,
  IgnoreReason,
} from "./dismissal";

export { decideFocusRestore } from "./focus-restore";
export type {
  FocusDestination,
  FocusRestore,
  FocusRestoreInput,
  FocusRestoreReason,
  OpenerState,
} from "./focus-restore";

// sheet-detents, sheet-drag, sheet-dismiss and sheet-scroll are part of this domain, so they are
// re-exported here: a module that only a deep import can reach is a module the domain does not ship.
export {
  DETENT_MERGE_DISTANCE,
  resolveDetents,
  detentIndexAt,
  smallestDetent,
  largestDetent,
} from "./sheet-detents";
export type {
  SheetDetent,
  DetentContext,
  ResolvedDetent,
} from "./sheet-detents";

export {
  DISMISS_DISTANCE,
  FLICK_VELOCITY,
  decideSheetDismiss,
} from "./sheet-dismiss";
export type {
  SheetDismissTrigger,
  SheetDismissCause,
  SheetDismissPolicy,
  SheetDismissDecision,
} from "./sheet-dismiss";

export {
  sheetAxis,
  dragTravel,
  sheetTranslate,
  SHEET_BAND,
  SHEET_PROJECTION_RATE,
  rubberBand,
  sheetDraggable,
  sheetExtent,
  decideSheetRelease,
} from "./sheet-drag";
export type {
  SheetDirection,
  SheetBand,
  SheetExtentInput,
  SheetExtent,
  SheetSnapBackReason,
  SheetRelease,
  SheetReleaseInput,
} from "./sheet-drag";

export {
  handoffScroll,
} from "./sheet-scroll";
export type {
  ScrollOwner,
  ScrollHandoffReason,
  SheetScrollInput,
  SheetScrollHandoff,
} from "./sheet-scroll";

export {
  SNAP_REM_BASE,
  closedExtent,
  decideDrawerRelease,
  drawerSpring,
  nearestSnapIndex,
  projectFling,
  resolveSnapPoints,
  snapExtent,
  snapIndexOf,
  stepSnapIndex,
} from "./drawer-snap";
export type {
  DrawerRelease,
  DrawerReleaseInput,
  ResolvedSnapPoint,
  SnapContext,
  SnapPoint,
} from "./drawer-snap";
