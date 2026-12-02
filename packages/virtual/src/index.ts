// Public surface of @bevelo/virtual.
//
// Consumers import from here only; `sizes.ts` is an internal helper and is not
// exported. The modules stay separate on disk so the pure ones can be tested
// with plain values and the binding one with jsdom, but the package presents one
// contract.
//
// Stability: the window, measure, anchor, grid and header maths and the virtualizer are
// @stable and follow semver. The viewport observer
// (`observeViewport`) is @experimental.

export { DEFAULT_OVERSCAN, computeRange } from "./range";
export type { Range, RangeIndex, RangeInput } from "./range";

export {
  defaultRangeExtractor,
  keepMounted,
  normalizeIndices,
  withStickyIndices,
} from "./extract";
export type { ExtractContext, RangeExtractor } from "./extract";

export { gridCells, gridWindow } from "./grid";
export type { FrozenEdges, GridCell, GridWindow, GridWindowOptions, SizeSource } from "./grid";

export { createSizeIndex, toRangeIndex } from "./measure";
export type { SizeIndex, SizeIndexOptions } from "./measure";

export { anchorFor, reconcileAnchor } from "./anchor";
export type { Anchor, AnchorPoint } from "./anchor";

export { createWindow } from "./bidirectional";
export type {
  BidirectionalWindow,
  WindowChange,
  WindowOptions,
  WindowSnapshot,
} from "./bidirectional";

export { observeViewport } from "./viewport";
export type { ViewportFacts, ViewportObserverOptions } from "./viewport";

export { createVirtualizer } from "./dom";
export type {
  Scheduler,
  Virtualizer,
  VirtualizerAlign,
  VirtualizerFollowOnAppend,
  VirtualizerOptions,
} from "./dom";

// Headers and horizontal windowing for a table: the band pins while the body
// scrolls, grouped headers resolve to column spans, and a wide table windows on
// its columns the same way the body windows on its rows.
export {
  columnWindow,
  columnWindowFromIndex,
  groupedHeaders,
  headerBand,
  stickyColumnOffsets,
  stickyTrailingColumnOffsets,
} from "./headers";
export type {
  ColumnWindow,
  ColumnWindowOptions,
  HeaderBand,
  HeaderBandOptions,
  HeaderGroup,
  HeaderRow,
  ResolvedHeaderGroup,
  StickyColumnOffset,
  StickyColumnWidths,
} from "./headers";

