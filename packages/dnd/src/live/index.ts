// The live half of the drag engine: the `createDnd` coordinator and the types a host or an
// adapter hook needs to drive it, plus its opt-in strategies. Tested in jsdom with geometry
// stubs.
//
// @experimental — may change in any minor release.

export { createDnd } from "./dnd";
export type { Dnd, DndOptions, DndZone } from "./dnd";
export { expandAfter } from "./expand";
export { clonePreview, inPlacePreview, overlayPreview } from "./preview";
export type { Preview, PreviewStrategy } from "./preview";
export { flipSettle } from "./settle";
export type { SettleContext, SettleDrop, SettleRun, SettleStrategy } from "./settle";
export type { ZoneSpec } from "./zones";
