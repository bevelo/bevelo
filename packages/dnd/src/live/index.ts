// The live half of the drag engine: the `createDnd` coordinator and the types a host or an
// adapter hook needs to drive it, plus its opt-in strategies. Tested in jsdom with geometry
// stubs.
//
// @experimental — may change in any minor release.

export { createDnd } from "./dnd";
export type { Dnd, DndItemOptions, DndOptions, DndPlugin, DndPlugins, DndZone, LiveDrag, OperationsOf, ZoneSpecOf } from "./dnd";
export { autoscroll, observeZones, selection, treeZones, virtualZones } from "./plugins";
export type { VirtualZonesOptions } from "./plugins";
export { boardZones, operations } from "../pure/plugins";
export type { BoardZonesOptions, ZoneCollision } from "../pure/plugins";
export { entityZones } from "../pure/entity-zones";
export type { EntityZoneRank, EntityZonesOptions } from "../pure/entity-zones";
export { DRAG_HIDDEN, DRAG_X, DRAG_Y, styleChannel, varsChannel } from "./writer";
export type { DragChannel, DragChannelFactory } from "./writer";
export { expandAfter } from "./expand";
export { clonePreview, inPlacePreview, overlayPreview } from "./preview";
export type { Preview, PreviewStrategy } from "./preview";
export { flipSettle } from "./settle";
export type { FlipSettleOptions, SettleContext, SettleDrop, SettleRun, SettleStrategy } from "./settle";
export type { AnyZoneSpec, ItemsShape, SourceShape, TreeSpec, ZoneSpec, ZoneSpecBase } from "./zones";
