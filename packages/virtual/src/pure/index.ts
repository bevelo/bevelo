// The DOM-free half of @bevelo/virtual: range maths over a prefix-sum size index, the
// extractors that decide which indices render, grid windows, key anchors, alignment and
// the track view a dnd zone reads.
//
// Stability: the Fenwick index, computeRange, the extractors and the grid maths are
// @stable; key anchors, alignedOffset and trackOf are @experimental, tagged per declaration.

export { DEFAULT_OVERSCAN, computeRange } from "./range";
export type { Range, RangeIndex, RangeInput } from "./range";
export { defaultRangeExtractor, keepMounted, normalizeIndices, withStickyIndices } from "./extract";
export type { ExtractContext, RangeExtractor } from "./extract";
export { gridCells, gridWindow } from "./grid";
export type { FrozenEdges, GridCell, GridWindow, GridWindowOptions, SizeSource } from "./grid";
export { createSizeIndex, createUniformSizeIndex, toRangeIndex } from "./measure";
export type { SizeIndex, SizeIndexOptions, SizeIndexReader, SizeIndexWriter } from "./measure";
export { createSheetSizeIndex } from "./sheet-index";
export type { SheetSizeIndex, SheetSizeIndexOptions } from "./sheet-index";
export { alignedOffset, anchoredStart, captureAnchor, restoreAnchor, trackOf } from "./anchor";
export type { Anchor, VirtualizerAlign, View } from "./anchor";
