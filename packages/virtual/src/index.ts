// Public surface of @ui-kit/virtual.
//
// Consumers import from here only; `sizes.ts` is an internal helper and is not
// exported. The modules stay separate on disk so the pure ones can be tested
// with plain values and the binding one with jsdom, but the package presents one
// contract.

export { DEFAULT_OVERSCAN, computeRange } from "./range";
export type { Range, RangeInput } from "./range";

export { createSizeIndex } from "./measure";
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

export { createVirtualizer } from "./dom";
export type {
  Scheduler,
  Virtualizer,
  VirtualizerAlign,
  VirtualizerOptions,
} from "./dom";
