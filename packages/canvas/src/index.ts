// The canvas engine's public surface.
//
// One entry, because the package is one thing: a document port, an engine that paints and
// hit-tests over it, the primitives a host's renderer draws with, and the tool layer that turns
// pointer input into document writes. The memory adapter is here rather than behind a subpath
// for the same reason — it is the reference implementation of the port, and a reader comparing
// an adapter against the contract should find both in one place.
//
// The tool layer is a session over the engine: `createCanvasSession` owns the selection, the tool
// registry and the overlay composition, and a host supplies its id policy and its element shape.
// Nothing in it attaches a DOM listener; the host does, and calls `pointer` and `keyDown`.
//
// The surface module (`./surface`) is the camera, hit test, dirty-rect and backing-size maths the
// engine is built on, plus the few functions that size a `<canvas>` element.
//
// Some members touch the DOM: the surface's element sizing, the bitmap export's default factory
// (`renderToBitmap`), and the SVG context's default text measure and image encoder
// (`createSvgContext`, `renderToSvg`). Each does so only when called — importing this module in a
// Node process with no DOM stays safe.
//
// What is deliberately absent: any storage, any synchronisation, any frame loop, any history,
// and any product vocabulary. A board is a host's idea; this package has never heard of one.
// Selection exists only because a tool needs it, and it is never stored in the document.
//
// @experimental — the engine and the tool layer are new; the whole surface may change in any minor release.

export type {
  CanvasChange,
  CanvasDocument,
  CanvasEditableDocument,
  CanvasElement,
  CanvasRenderer,
} from "./types";

export { compareOrder, orderAfter, orderBefore, orderBetween } from "./order";

export { createCanvasSession } from "./session";
export type {
  CanvasSession,
  CanvasSessionOptions,
  PointerLike,
  SurfaceBox,
  ToolRegistration,
} from "./session";

export { canvasTools } from "./tools";
export type { DefaultToolRegistration } from "./tools";

export { connectorTool, CONNECTOR_PORT_SNAP_PX, CONNECTOR_STROKE_WIDTH } from "./tools/connector";
export { frameTool, FRAME_THRESHOLD_PX } from "./tools/frame";
export { insidePolygon, lassoTool } from "./tools/lasso";

export {
  ARROW_HALF_WIDTH_FACTOR,
  ARROW_LENGTH_FACTOR,
  CONNECTOR_REACH_FACTOR,
  CURVE_HANDLE_RATIO,
  CURVE_MAX_SEGMENTS,
  CURVE_MIN_SEGMENTS,
  CURVE_STEP_WORLD,
  CONNECTOR_LABEL_CHAR_WIDTH,
  CONNECTOR_LABEL_FONT_SIZE,
  CONNECTOR_LABEL_MAX_CHARS,
  CONNECTOR_LABEL_PADDING_X,
  CONNECTOR_LABEL_PADDING_Y,
  CONNECTOR_PORTS,
  ELBOW_AVOID_BEND_COST,
  ELBOW_AVOID_CLEARANCE,
  ELBOW_AVOID_MARGIN,
  ELBOW_AVOID_MAX_EXPANSIONS,
  ELBOW_AVOID_MAX_OBSTACLES,
  anchorPoint,
  avoidObstacles,
  avoidRegion,
  connectorGeometry,
  connectorLabelBox,
  elbowAvoidRoute,
  labelHit,
  labelText,
  nearestPort,
  routeMidpoint,
  arrowTriangles,
  connectorBounds,
  connectorExtent,
  connectorRoute,
  curvedControls,
  curvedRoute,
  elbowRoute,
  exitPoint,
  overlaps,
  straightRoute,
} from "./connector";
export type {
  CanvasConnectorFields,
  ConnectorAnchor,
  ConnectorAnchors,
  ConnectorArrow,
  ConnectorGeometry,
  ConnectorPort,
  ConnectorPredicate,
  ConnectorRouting,
  ElbowAvoidBudget,
  PortSnap,
} from "./connector";

export { normalizeAngle, rotateHandlePoint, rotationView, turnedBox, ROTATE_HANDLE_RADIUS_PX, ROTATE_OFFSET_PX, ROTATE_SNAP } from "./rotation";
export type { CanvasRotation, RotationView } from "./rotation";

export { handlePoint, isCorner, moveCentreInto, resizeBox, resizeTurned, scaleInto, turnedHandlePoint, RESIZE_HANDLES } from "./resize";
export type { ResizeHandle, ResizeOptions, TurnedFrame } from "./resize";
export { handlePoints, handleTarget, handleUnder, EDGE_HANDLE_MIN_PX } from "./handles";
export type { HandleTarget } from "./handles";

export { alignBoxes, distributeBoxes } from "./align";
export type { AlignMode, Placement } from "./align";

export { CANVAS_CLIPBOARD_TYPE, collectClipboard, parseClipboard, preparePaste, serializeClipboard } from "./clipboard";
export type { CanvasClipboard, ClipboardReferences } from "./clipboard";

export { accessibleOutline, readingOrder } from "./a11y";
export type { AccessibleNode } from "./a11y";

export { edgeGuide, snapEdge, snapOffset, SNAP_THRESHOLD_PX } from "./snap";
export type { SnapGuide, SnapOptions, SnapResult } from "./snap";

export { createStructure, NO_STRUCTURE } from "./structure";
export type { CanvasStructure, ContainerKind, StructureOptions, StructureView } from "./structure";

export { arrangeOrders } from "./arrange";
export type { ArrangeMode, StackEntry } from "./arrange";

export { deriveConnectors } from "./connector-derive";
export type { DeriveConnectorsOptions, DerivedConnectors } from "./connector-derive";

export { createDraftDocument } from "./draft";
export type { DraftDocument, DraftDocumentOptions, DraftFields } from "./draft";

export { GEOMETRY_FIELDS, isGeometryField, readField, withField } from "./fields";
export type { GeometryField } from "./fields";

export {
  createPresenceLayer,
  livePeers,
  pendingEntries,
  pendingToRecord,
  previewElement,
  withPresence,
  CURSOR_ARROW,
  CURSOR_EDGE_PX,
  GHOST_WIDTH_PX,
  PEER_OUTLINE_OUTSET_PX,
  PEER_OUTLINE_WIDTH_PX,
  PRESENCE_EXPIRE_MS,
  PRESENCE_FONT,
  TAG_HEIGHT_PX,
  TAG_MAX_WIDTH_PX,
  TAG_MIN_WIDTH_PX,
  TAG_OFFSET_PX,
  TAG_PADDING_PX,
} from "./presence";
export type { PresenceLayer, PresenceOptions, PresencePeer, PresencePending } from "./presence";

export { boundsOfElements, documentBounds, fitCamera, FIT_CAMERA_DEFAULTS } from "./camera-fit";
export type { FitCameraOptions } from "./camera-fit";

export { drawMinimap, minimapCamera, minimapLayout, MINIMAP_PADDING_PX } from "./minimap";
export type { MinimapLayout, MinimapStyle } from "./minimap";

export { createTextEditor } from "./text-edit";
export type { CanvasTextEditor, CanvasTextEditorOptions } from "./text-edit";

export type { CanvasToolRegistry } from "./registry";

export type {
  CanvasKeyEvent,
  CanvasPointerEvent,
  CanvasTool,
  CanvasToolCore,
  ElementTraits,
  SelectionView,
  SnapView,
  ToolContext,
  ToolEngine,
  ToolFactory,
  ToolIntent,
  ToolView,
} from "./tool";

export { createCanvasEngine } from "./engine";
export type { CanvasEngine, CanvasEngineOptions, CanvasFrame } from "./engine";

export { memoryDocument } from "./memory";
export type { MemoryDocument, MemoryDocumentOptions, MemoryElement } from "./memory";

export { renderToBitmap, renderToSvg } from "./export";
export type { BitmapCanvasFactory, RenderToBitmapOptions, RenderToSvgOptions, RenderedBitmap, RenderedSvg } from "./export";

export { createSvgContext } from "./svg";
export type { SvgCanvas, SvgContextOptions } from "./svg";

export {
  decodeStroke,
  drawConnector,
  drawConnectorLabel,
  drawEllipse,
  drawImage,
  drawTextBlock,
  layoutText,
  TEXT_FONT_FAMILY,
  TEXT_FONT_SIZE,
  TEXT_LINE_HEIGHT,
  drawLine,
  drawRect,
  drawRoundedRect,
  drawStroke,
  drawText,
  encodeStroke,
  INK_PRECISION,
  INK_PRESSURE_PRECISION,
  placedGeometry,
  pressureVaries,
  strokeBounds,
} from "./draw";
export { DEFAULT_PRESSURE, hasPressure, pressureOf, strokeOutline } from "./ink-outline";
export type { InkOutline, StrokeOutlineOptions } from "./ink-outline";
export type {
  CanvasImageCrop,
  CanvasImageFilter,
  CanvasImageMask,
  CanvasImageStyle,
  CanvasShadow,
  CanvasStyle,
  CanvasTextStyle,
  ImageFit,
  InkPoint,
  InkStyle,
  MeasureText,
  TextLayoutOptions,
  TextLine,
} from "./draw";

export { loadImageBitmap } from "./image";
export type { LoadImageOptions } from "./image";

export { canvasAgentTools } from "./agent";
export type { CanvasAgentTool } from "./agent";

export * from "./surface";
