// Public surface of @bevelo/canvas: document port, 2D/WebGL2/WebGPU engine, tools, collab, and drawing primitives.
// @experimental — may change in any minor release.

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
export type { CanvasSelectionStyle } from "./compose";

export { canvasTools } from "./tools";
export type { DefaultToolRegistration } from "./tools";

export { connectorTool } from "./tools/connector";
export { frameTool } from "./tools/frame";
export { insidePolygon, lassoTool } from "./tools/lasso";

export {
  CONNECTOR_PORTS,
  anchorPoint,
  avoidObstacles,
  avoidRegion,
  connectorGeometry,
  endPoint,
  freeEndBox,
  isFreeEnd,
  sidePorts,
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

export { normalizeAngle, rotateHandlePoint, rotationView, turnedBox } from "./rotation";
export type { CanvasRotation, RotationView } from "./rotation";

export { handlePoint, isCorner, moveCentreInto, resizeBox, resizeTurned, scaleInto, turnedHandlePoint, RESIZE_HANDLES } from "./resize";
export type { ResizeHandle, ResizeOptions, TurnedFrame } from "./resize";
export { handlePoints, handleTarget, handleUnder } from "./handles";
export type { HandleTarget } from "./handles";

export { alignBoxes, distributeBoxes } from "./align";
export type { AlignMode, Placement } from "./align";

export { CANVAS_CLIPBOARD_TYPE, collectClipboard, parseClipboard, preparePaste, serializeClipboard } from "./clipboard";
export type { CanvasClipboard, ClipboardReferences } from "./clipboard";

export { accessibleOutline, readingOrder } from "./a11y";
export type { AccessibleNode } from "./a11y";

export { edgeGuide, snapEdge, snapOffset } from "./snap";
export type { SnapGuide, SnapOptions, SnapResult } from "./snap";

export { createStructure, NO_STRUCTURE } from "./structure";
export type { CanvasStructure, ContainerKind, StructureOptions, StructureView } from "./structure";

export { arrangeOrders } from "./arrange";
export type { ArrangeMode, StackEntry } from "./arrange";

export { deriveConnectors } from "./connector-derive";
export { insideOutline, nearestOnOutline, outlineCrossing, sameOutline } from "./outline";
export type { ConnectorOutline } from "./outline";
export type { DeriveConnectorsOptions, DerivedConnectors } from "./connector-derive";

export { createDraftDocument } from "./draft";
export type { DraftDocument, DraftDocumentOptions, DraftFields } from "./draft";

export { GEOMETRY_FIELDS, isGeometryField, readField, withField } from "./fields";
export type { GeometryField } from "./fields";

export {
  applyPresenceTransform,
  createPresenceLayer,
  livePeers,
  pendingEntries,
  pendingToRecord,
  pendingToTransform,
  previewElement,
  withPresence,
} from "./presence";
export type { PresenceLayer, PresenceOptions, PresencePeer, PresencePending, PresenceTransform } from "./presence";

export { createProposalLayer, withProposal } from "./proposal";
export type {
  CanvasProposalItem,
  CanvasProposalKind,
  CanvasProposalStatus,
  ProposalLayer,
  ProposalLayerOptions,
} from "./proposal";

export { boundsOfElements, documentBounds, fitCamera } from "./camera-fit";
export type { FitCameraOptions } from "./camera-fit";

export { drawMinimap, minimapCamera, minimapLayout } from "./minimap";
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

export { createCanvasEngine, createCanvasEngineAsync } from "./engine";
export type { CanvasAsyncEngineOptions, CanvasEngine, CanvasEngineOptions, CanvasFrame, CanvasPaintOutside } from "./engine";
export type { CanvasTileOptions } from "./tiles";

export { createCanvasBackend, createGpuAtlas, createGpuBatch, parseGpuColor, probeCanvasBackend } from "./gpu";
export type {
  CanvasAtlasRegion,
  CanvasBackendAttempt,
  CanvasBackendInfo,
  CanvasBackendKind,
  CanvasBackendOptions,
  CanvasBackendPreference,
  CanvasGpuAtlas,
  CanvasGpuBatch,
  CanvasGpuColor,
  CanvasGpuEncoder,
  CanvasRenderBackend,
  CanvasRenderFrame,
} from "./gpu";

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
  fitTextLayout,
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
  placedGeometry,
  pressureVaries,
  strokeBounds,
} from "./draw";
export { hasPressure, pressureOf, strokeOutline } from "./ink-outline";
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
  TextFitMode,
  TextFitOptions,
  TextFitResult,
  TextLayoutOptions,
  TextLine,
} from "./draw";

export { loadImageBitmap } from "./image";
export type { LoadImageOptions } from "./image";

export { canvasAgentTools, createCanvasCollabHub } from "./agent";
export type {
  CanvasAgentTool,
  CanvasCollabConflict,
  CanvasCollabHub,
  CanvasCollabHubOptions,
  CanvasCollabOp,
  CanvasCollabTxOptions,
  CanvasCollabTxResult,
  CanvasLease,
  CanvasLeaseResult,
  CanvasRegionQueryOptions,
  CanvasRegionQueryResult,
  CanvasSelectiveUndoResult,
} from "./agent";

export * from "./surface";

