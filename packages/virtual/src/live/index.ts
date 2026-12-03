// Public surface of @bevelo/virtual: the live virtualizer plus every name of `./core`
// and `./headers`, so one import reaches the whole package.
//
// Stability: the re-exported maths keep their own tags; createVirtualizer is
// @experimental, tagged in its module.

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
