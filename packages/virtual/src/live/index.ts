// Public surface of @bevelo/virtual: the live virtualizer plus every name of `./core`
// and `./headers`, so one import reaches the whole package.
//
// Stability: the re-exported maths keep their own tags; createVirtualizer and
// observeViewport are @experimental, tagged in their modules.

export * from "../pure/index";
export * from "../pure/headers";
export { createVirtualizer } from "./virtualizer";
export type {
  ScrollToItemOptions,
  VirtualItem,
  Virtualizer,
  VirtualizerOptions,
  VirtualSnapshot,
} from "./virtualizer";
export { observeViewport } from "./viewport";
export type { ViewportFacts, ViewportObserverOptions } from "./viewport";
