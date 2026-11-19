// The platform foundation's public surface: what the page is, what it prefers, and
// what it can do — as values, plus one adapter.
//
// Ten modules, one vocabulary. `environment` classifies the platform,
// `viewport` holds the page's measurements, `media` the user's preferences,
// `observation` the watches and their deliveries, `visibility` whether anything is
// worth doing, `pointer` the idle question, `clipboard` the copy port,
// `document-policy` the page-level decisions a modal makes, `keycaps` what a
// shortcut prints, and `dom` the only file that touches a document.
//
// The split is deliberate: everything except `dom` is a function of values, so a
// component can call it during a render and a test can assert the awkward cases
// without a browser. Nothing in core imports this file, so a component that needs
// one behaviour does not pay for the others.

export { isTouchDevice, platformOf } from "./environment";
export type { KeyboardPlatform, PlatformProbe } from "./environment";

export { keycapOrder, keycaps } from "./keycaps";
export type { ChordShape, Keycap, ModifierKind } from "./keycaps";

export {
  coveredBottom,
  isZoomed,
  onScreen,
  sameViewport,
  viewportMetrics,
  visibleRect,
} from "./viewport";
export type { Insets, Point, Rect, Size, ViewportMetrics, ViewportSample } from "./viewport";

export {
  BREAKPOINTS,
  MEDIA_QUERIES,
  breakpointOf,
  inputProfile,
  mediaChanges,
  mediaSnapshot,
} from "./media";
export type {
  Breakpoint,
  BreakpointName,
  ColorScheme,
  ContrastPreference,
  InputKind,
  InputProfile,
  MediaAspect,
  MediaFacts,
  MediaSnapshot,
  Orientation,
  PointerPrecision,
} from "./media";

export {
  RESIZE_TOLERANCE,
  SCROLL_TOLERANCE,
  applyResizeBatch,
  observationPlan,
  scrollEdges,
} from "./observation";
export type {
  BoxSize,
  ObservationPlan,
  ObserveRequest,
  ObserveRole,
  ResizeBatch,
  ResizeEntryLike,
  ResizeState,
  ScrollBox,
  ScrollEdges,
} from "./observation";

export { crossedVisibility, visibilityPolicy, visibilityState } from "./visibility";
export type {
  Crossing,
  CrossingOptions,
  VisibilityPolicy,
  VisibilitySignals,
  VisibilityState,
} from "./visibility";

export { IDLE_AFTER, idleThreshold, pointerActivity, pointerIdle, pointerState } from "./pointer";
export type { PointerKind, PointerSignal, PointerState } from "./pointer";

export { canReadClipboard, clipboardFailure, clipboardStrategy } from "./clipboard";
export type {
  ClipboardEnvironment,
  ClipboardFailure,
  ClipboardPort,
  ClipboardRead,
  ClipboardStrategy,
  ClipboardWrite,
} from "./clipboard";

export { focusPull, inertKeys, scrollLockEdits } from "./document-policy";
export type {
  FocusGuardState,
  FocusPull,
  PageRegion,
  PhysicalSide,
  RegionRole,
  ScrollLockEdits,
  ScrollLockInput,
} from "./document-policy";

export {
  applyInertRegions,
  bindKeyboardInset,
  bindMediaQueries,
  bindObservation,
  bindViewportMetrics,
  createClipboardPort,
  lockPageScroll,
  readMediaSnapshot,
  readPlatform,
  readViewportMetrics,
  trackPointer,
} from "./dom";
export type {
  AdapterCleanup,
  InertRegionsOptions,
  ObservationOptions,
  ObservationReport,
  PointerTracker,
  PointerTrackerOptions,
} from "./dom";
