// The drag as data: one reducer advances it, and every preview fact (sibling shifts, the
// placeholder, the drop result) is derived from the state instead of stored beside it. The
// previous hit lives in the state, so hysteresis needs no closure. Placements name keys, so
// a result stays valid against a filtered or virtual view and a move applies idempotently.
//
// The reducer itself moves one item within a list zone, or a tree zone that carries its own
// outline. Several zones, selections and the other operations are plugins (`./plugins`):
// each fills one hook below, so an app that never imports one ships none of its branch.
//
// @experimental — may change in any minor release.

import type { Axis, ItemTrack, Point, Rect, Size } from "@bevelo/runtime/geometry";
import { rectContains } from "@bevelo/runtime/geometry";
import { shallowEqualRecord } from "@bevelo/runtime/equal";
import {
  along,
  crossOf,
  crossSpan,
  lanesOf,
  locate,
  mainOf,
  placementOf,
  same,
  sizeAlong,
  slotDelta,
  slotPosition,
  subtreeOf,
  zero,
  zoneById,
} from "./layout";
import { rowsFor, rowsOf } from "./rows";
import type { Rows } from "./rows";
import { listGapTarget, slotHit } from "./target";

export { boardZones, carrySelection, operationFor, operations } from "./plugins";
export type { BoardZonesOptions, ZoneCollision } from "./plugins";
export { entityZones } from "./entity-zones";
export type { EntityZoneRank, EntityZonesOptions } from "./entity-zones";

export type Operation = "move" | "copy" | "swap" | "link";

/** Stable interaction identity for collision ownership. Not a business payload. */
export interface EntityIdentity {
  /** Product-level interaction type, such as "block" or "board-card". */
  readonly type: string;
  /** Optional equality scope for containers that belong together, such as one board id. */
  readonly scope?: string;
}

export interface Modifiers {
  readonly alt: boolean;
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
}

export const noModifiers: Modifiers = { alt: false, shift: false, ctrl: false, meta: false };

/**
 * Where an item sits, by key. `parentId` is the zone id for a list, the parent node id (null =
 * root) for a tree. `before` is the next sibling, null = last. Never names a dragged key.
 */
export interface Placement {
  readonly parentId: string | null;
  readonly before: string | null;
}

export interface TreeRules {
  /** Pixels of cross-axis travel per level. */
  readonly indent: number;
  depthOf(key: string): number;
  /** Deepest allowed depth; root children are depth 0. */
  readonly maxDepth?: number | undefined;
  /** May `ids` become children of `parentId`? Called during projection; keep it O(1). */
  canNest?(parentId: string | null, ids: readonly string[]): boolean;
}

/** What every zone has: its id, axis, hit frame, content origin and track. */
export interface ZoneBase {
  readonly id: string;
  readonly axis: Axis;
  /** Where hits count: the zone box clipped by its scrollers, in viewport coordinates. */
  readonly frame: Rect;
  /** Viewport position of track offset 0; the only thing scrolling changes. */
  readonly origin: Point;
  readonly track: ItemTrack;
  /** Which point projects slots in this zone. Default "preview-center". */
  readonly hitPoint?: "preview-center" | "pointer";
  /** Identity of this drop surface/container, when the host declares one. */
  readonly entity?: EntityIdentity;
}
export interface ListZone extends ZoneBase {
  readonly kind: "list";
}
export interface TreeZone extends ZoneBase, TreeRules {
  readonly kind: "tree";
  /** The tree maths: `outline` from `@bevelo/dnd/tree`. */
  readonly outline: Outline;
}

/** Tree maths behind a tree zone; `outline` from `@bevelo/dnd/tree` implements it. */
export interface Outline {
  /** The tree zone over `base`. `rules` reads the host's latest rules on every call. */
  zone(base: ZoneBase, rules: () => TreeRules): TreeZone;
  /** The row at `index` with its visible descendants: one past the last of them, and how many levels they span below it. */
  subtree(zone: TreeZone, index: number): { readonly end: number; readonly height: number };
  /** Where the row at `index` sits by key, skipping carried keys. */
  placement(zone: TreeZone, index: number, carried: ReadonlySet<string>): Placement;
  /** 1-based position of track index `at` among non-carried siblings at `depth`, and their count. */
  siblings(zone: TreeZone, at: number, depth: number, carried: ReadonlySet<string>): { position: number; total: number };
  /** The gap target at row gap `gap` for depth intent `want`; null when no depth is allowed there. */
  gap(zone: TreeZone, gap: number, want: number, source: DragSource, carried: ReadonlySet<string>): GapTarget | null;
  /** A pointer's depth intent: the source depth plus its cross-axis travel over the indent, mirrored in RTL. */
  depth(zone: TreeZone, pointer: Point, source: DragSource, rtl: boolean): number;
}
export type Zone = ListZone | TreeZone;

/** The geometry snapshot the DOM layer builds. A new object per change. */
export interface DragLayout {
  readonly zones: readonly Zone[];
}

export interface Hit {
  readonly zoneId: string;
  /** [0, rows] over the track minus carried keys, by the midpoint rule on the preview centre. */
  readonly gap: number;
  readonly item: { readonly key: string; readonly index: number; readonly part: "before" | "inside" | "after" } | null;
}

/** A target item's spatial edge, as a target projection classifies it. */
export type DropEdge = "before" | "after" | "into" | "beside-start" | "beside-end";

/** Facts a target projection knows but a key-based placement cannot express. */
export interface TargetFacts {
  readonly key: string;
  readonly edge: DropEdge;
}

export interface GapTarget {
  readonly kind: "gap";
  readonly zoneId: string;
  readonly placement: Placement;
  readonly index: number;
  readonly depth: number;
  /** Exact target evidence for hosts that understand the projection's edge vocabulary. */
  readonly facts?: TargetFacts;
  /** False paints the insertion as an indicator instead of translating siblings open. Default true. */
  readonly siblingShifts?: boolean;
}
/** The item under the preview, as a policy sees it. */
export interface ItemHit {
  readonly kind: "item";
  readonly zoneId: string;
  readonly key: string;
  readonly index: number;
}
/** An item chosen as the target: the operation that chose it built its drop and its paint. */
export interface ItemTarget extends ItemHit {
  /** The drop it makes; null when it would change nothing. */
  readonly result: DropResult | null;
  /** The translate the item paints meanwhile: a swap ghosts it to the primary's slot. */
  readonly shift: Point;
}
export type DropTarget = GapTarget | ItemTarget;

export interface DragSource {
  /** What the result names: the primary plus selection roots, in zone then track order. */
  readonly ids: readonly string[];
  /** What moves on screen: ids plus their visible tree descendants. */
  readonly carried: readonly string[];
  readonly primary: string;
  /** Parallel to `ids`. */
  readonly from: readonly Placement[];
  /** Zone of the primary. */
  readonly zoneId: string;
  /** Primary slot size: the gap size and the preview size. */
  readonly size: Size;
  /** Pointer offset inside the primary at start. */
  readonly grab: Point;
  /** Primary depth in a tree zone, else 0. */
  readonly depth: number;
  /** Deepest carried depth below its root. */
  readonly height: number;
  /** Snapshot of the primary item's interaction identity, when registered. */
  readonly entity?: EntityIdentity;
}

export type InputKind = "pointer" | "keyboard";

/** Why a drag ended without a drop. */
export type DragCancelReason =
  | "escape"
  | "pointercancel"
  | "contextmenu"
  | "hidden"
  | "resize"
  | "blur"
  | "external"
  | "unmounted";

/** How the active part of a drag ended. A drop with a null result is not a cancel. */
export type DragOutcome =
  | { readonly type: "drop" }
  | { readonly type: "cancel"; readonly reason: DragCancelReason };

export type DragState<Op extends Operation = Operation> =
  | { readonly phase: "idle" }
  | {
      readonly phase: "dragging";
      readonly input: InputKind;
      readonly source: DragSource;
      /** Keyboard: the target slot's centre, so the preview and scroll-into-view follow it. */
      readonly pointer: Point;
      readonly modifiers: Modifiers;
      readonly layout: DragLayout;
      /** The last hit; hysteresis compares against it. */
      readonly hit: Hit | null;
      /** Tree depth intent: pointer travel over indent, or the keyboard's last projected depth. */
      readonly depth: number;
      readonly operation: Op | null;
      /** Null: dropping now cancels. */
      readonly target: DropTarget | null;
    }
  | {
      readonly phase: "dropping";
      readonly input: InputKind;
      readonly source: DragSource;
      /** The last collision, even when policy made it an invalid drop target. */
      readonly hit: Hit | null;
      readonly operation: Op | null;
      readonly target: DropTarget | null;
      readonly result: DropResult<Op> | null;
      readonly outcome: DragOutcome;
    };

export const idle: DragState<never> = { phase: "idle" };

/** Interaction identities carried through a drop result when the host registered them. */
export interface DropResultEntities {
  /** Snapshot of the primary dragged item's identity. */
  readonly sourceEntity?: EntityIdentity;
  /** Identity of the destination zone/container, not of a business item payload. */
  readonly targetZoneEntity?: EntityIdentity;
}

/** Distributes over Op. A move to the source's own placement yields null (no onDrop). */
export type DropResult<Op extends Operation = Operation> = Op extends "move" | "copy"
  ? DropResultEntities & {
      readonly operation: Op;
      readonly zone: string;
      readonly ids: readonly string[];
      readonly from: readonly Placement[];
      readonly to: Placement;
      readonly depth: number;
      readonly facts?: TargetFacts;
    }
  : Op extends "swap"
    ? DropResultEntities & {
        readonly operation: "swap";
        readonly zone: string;
        readonly ids: readonly [string];
        readonly from: readonly [Placement];
        readonly with: string;
        readonly withFrom: Placement;
      }
    : DropResultEntities & {
        readonly operation: "link";
        readonly zone: string;
        readonly ids: readonly string[];
        readonly from: readonly Placement[];
        readonly onto: string;
      };

export type StepDirection = "prev" | "next" | "zone-prev" | "zone-next" | "indent" | "outdent";

/** Everything that advances a drag. The DOM layer produces these; nothing else changes state. */
export type DragInput =
  | {
      readonly type: "start";
      readonly ids: readonly string[];
      readonly primary: string;
      readonly input: InputKind;
      readonly pointer: Point;
      readonly layout: DragLayout;
      readonly modifiers: Modifiers;
      /** Snapshot of the primary item's interaction identity, when registered. */
      readonly entity?: EntityIdentity;
    }
  | { readonly type: "move"; readonly pointer: Point }
  | { readonly type: "layout"; readonly layout: DragLayout }
  | { readonly type: "modifiers"; readonly modifiers: Modifiers }
  | { readonly type: "step"; readonly direction: StepDirection }
  | { readonly type: "drop" }
  | { readonly type: "cancel"; readonly reason: DragCancelReason }
  | { readonly type: "settled" };

export interface Proposal {
  readonly modifiers: Modifiers;
  readonly input: InputKind;
  readonly source: DragSource;
  /** The gap under the preview, for move and copy. */
  readonly gap: GapTarget | null;
  /** The item under the preview, for swap and link; null unless `operations()` is installed. */
  readonly item: ItemHit | null;
  /** Identity of the hit zone/container, when it declares one. */
  readonly targetZoneEntity?: EntityIdentity;
}

/** Host policy: the operation, or null for "no drop here". The one accept/reject hook. */
export type DropPolicy<Op extends Operation> = (proposal: Proposal) => Op | null;

export interface DragConfig<Op extends Operation> {
  /**
   * Accepts or refuses each proposal. Without `operations()` it may only answer "move" or
   * null; with it, the default is `operationFor(modifiers, operations)`.
   */
  readonly policy?: DropPolicy<Op>;
  /** Pixels a pointer must pass a midpoint by, or penetrate a new zone; default 8. */
  readonly hysteresis?: number;
  /** Mirrors the indent direction. */
  readonly rtl?: boolean;
  /** Reducer plugins: `boardZones()`, `operations()`, the carry of `selection()`. */
  readonly plugins?: readonly AnyPlugin[];
}

/** One lifted key: the zone and slot it was lifted from. */
export interface Root {
  readonly key: string;
  readonly zone: Zone;
  readonly index: number;
}

/** What a lift carries: the roots the result names, every key that moves, the subtree height. */
export interface Carry {
  readonly roots: readonly Root[];
  readonly carried: readonly string[];
  readonly height: number;
}

/**
 * What a plugin adds to the reducer. Each hook has one owner, and the reducer falls back to a
 * single list when a hook is absent.
 */
export interface DragPlugin<Op extends Operation = never, Shape = never, Extra = never> {
  /**
   * Type only, never set: the operations this plugin allows, the zone spec shape it adds as an
   * alternative to `items`, and the fields it adds to every zone spec.
   */
  readonly types?: { readonly op: Op; readonly shape: Shape; readonly extra: Extra };
  /** `selection()`: what a lift of `primary` carries when `ids` were chosen. */
  readonly carry?: (layout: DragLayout, ids: readonly string[], primary: string) => Carry;
  /** `boardZones()`: the zone under `point`, sticky against the previous hit's zone by `hysteresis`. */
  readonly zoneAt?: (
    layout: DragLayout,
    point: Point,
    previous: Hit | null,
    hysteresis: number,
    source?: DragSource,
  ) => Zone | undefined;
  /** `boardZones()`: the zone `by` steps from `zone`, for a cross-axis keyboard step. */
  readonly across?: (layout: DragLayout, zone: Zone, by: number, source?: DragSource) => Zone | undefined;
  /** Multi-zone plugins: main-axis keyboard overflow follows `across` instead of clamping inside the current zone. */
  readonly mainAxisSequence?: true;
  /** `operations()` and target projections: the operation and the target for a hit, from the gap there and the policy. */
  readonly choose?: (
    config: DragConfig<Operation>,
    state: Dragging<Operation>,
    gap: GapTarget | null,
    hit: Hit,
    zone: Zone,
  ) => readonly [Operation | null, DropTarget | null];
}

/** A plugin of any operations and spec, as the reducer holds them. */
export type AnyPlugin = DragPlugin<any, any, any>;

export type Dragging<Op extends Operation = Operation> = Extract<DragState<Op>, { readonly phase: "dragging" }>;
export type Dropping<Op extends Operation = Operation> = Extract<DragState<Op>, { readonly phase: "dropping" }>;

const DEFAULT_HYSTERESIS = 8;
const noKeys: ReadonlySet<string> = /* @__PURE__ */ new Set();

function endDrag<Op extends Operation>(state: Dragging<Op>, result: DropResult<Op> | null, outcome: DragOutcome): Dropping<Op> {
  return {
    phase: "dropping",
    input: state.input,
    source: state.source,
    hit: state.hit,
    operation: state.operation,
    target: state.target,
    result,
    outcome,
  };
}

/** `previous` when `next` says the same thing, so selectors keep their reference. */
const keep = <T>(previous: T, next: T): T => (same(previous, next) ? previous : next);

/** `state` when every field of `next` is the very same value, so an input that changes nothing returns it. */
const unless = <T extends object>(state: T, next: T): T =>
  shallowEqualRecord(state, next) ? state : next;

/**
 * Pure and total. An input that changes nothing returns the same reference.
 * Pointer input re-hit-tests the preview centre; keyboard steps move over track slots and
 * place the pointer on the target slot. `start` while dragging, `drop` or `cancel` outside
 * dragging, and `settled` outside dropping are ignored.
 */
export function dragReducer<Op extends Operation>(
  config: DragConfig<Op>,
): (state: DragState<Op>, input: DragInput) => DragState<Op> {
  const hooks: AnyPlugin = Object.assign({}, ...(config.plugins ?? []));
  return (state, input) => {
    const { type } = input;
    if (type === "start") return state.phase === "dragging" ? state : (begin(config, hooks, input) ?? state);
    if (type === "settled") return state.phase === "dropping" ? idle : state;
    if (state.phase !== "dragging") return state;
    if (type === "drop" || type === "cancel") {
      return endDrag(
        state,
        type === "drop" ? resultOf(state) : null,
        type === "drop" ? { type: "drop" } : { type: "cancel", reason: input.reason },
      );
    }
    if (type === "move") {
      return state.input !== "pointer" || same(state.pointer, input.pointer)
        ? state
        : byPointer(config, hooks, state, input.pointer, state.layout);
    }
    if (type === "modifiers") {
      return same(state.modifiers, input.modifiers)
        ? state
        : resolve(config, hooks, { ...state, modifiers: input.modifiers }, state.hit, state.depth);
    }
    if (type === "step") return state.input === "keyboard" ? step(config, hooks, state, input.direction) : state;
    const { layout } = input;
    if (layout === state.layout) return state;
    const home = locate(layout, state.source.primary);
    if (home === undefined) return endDrag(state, null, { type: "cancel", reason: "unmounted" });
    if (state.input === "pointer") return byPointer(config, hooks, state, state.pointer, layout);
    const zone = zoneById(layout, state.hit?.zoneId) ?? home.zone;
    return byKeyboard(config, hooks, { ...state, layout }, zone, state.hit?.gap ?? 0, state.depth);
  };
}

/** The start input made into a dragging state, or null when the primary is in no zone. */
function begin<Op extends Operation>(
  config: DragConfig<Op>,
  hooks: AnyPlugin,
  input: Extract<DragInput, { type: "start" }>,
): Dragging<Op> | null {
  const { layout, primary } = input;
  const home = locate(layout, primary);
  if (home === undefined) return null;
  const { roots, carried, height } = hooks.carry?.(layout, input.ids, primary) ?? carryOne({ key: primary, ...home });
  const carriedSet = new Set(carried);
  const { zone, index } = home;
  const topLeft = slotPosition(zone, index);
  const rect = zone.track.rectOf?.(index);
  const lane = rect === undefined ? crossSpan(zone)[1] / lanesOf(zone) : sizeAlong(rect, zone.axis === "x" ? "y" : "x");
  const main = zone.track.sizeOf(index);
  const depth = zone.kind === "tree" ? zone.depthOf(primary) : 0;
  const source: DragSource = {
    ...(input.entity === undefined ? {} : { entity: input.entity }),
    ids: roots.map((root) => root.key),
    carried,
    primary,
    from: roots.map((root) => placementOf(root.zone, root.index, carriedSet)),
    zoneId: zone.id,
    size: zone.axis === "x" ? { width: main, height: lane } : { width: lane, height: main },
    grab: { x: input.pointer.x - topLeft.x, y: input.pointer.y - topLeft.y },
    depth,
    height,
  };
  const start: Dragging<Op> = {
    phase: "dragging",
    input: input.input,
    source,
    pointer: input.pointer,
    modifiers: input.modifiers,
    layout,
    hit: null,
    depth,
    operation: null,
    target: null,
  };
  return input.input === "keyboard"
    ? byKeyboard(config, hooks, start, zone, rowsFor(zone.track, carried).rankOf(index), depth)
    : byPointer(config, hooks, start, input.pointer, layout);
}

/** What a lift of one root carries: the root and its subtree. */
function carryOne(root: Root): Carry {
  const { zone, index } = root;
  const { end, height } = subtreeOf(zone, index);
  const carried: string[] = [];
  for (let at = index; at < end; at += 1) carried.push(zone.track.keyAt(at));
  return { roots: [root], carried, height };
}

function byPointer<Op extends Operation>(
  config: DragConfig<Op>,
  hooks: AnyPlugin,
  state: Dragging<Op>,
  pointer: Point,
  layout: DragLayout,
): Dragging<Op> {
  const { source } = state;
  const centre = {
    x: pointer.x - source.grab.x + source.size.width / 2,
    y: pointer.y - source.grab.y + source.size.height / 2,
  };
  const hit = hitTestRaw(layout, centre, state.hit, config.hysteresis ?? DEFAULT_HYSTERESIS, source.carried, hooks.zoneAt, source, pointer);
  const zone = zoneById(layout, hit?.zoneId);
  const depth = zone?.kind === "tree" ? zone.outline.depth(zone, pointer, source, config.rtl === true) : source.depth;
  return resolve(config, hooks, { ...state, pointer, layout }, hit, depth);
}

/** Along the track: prev and next. Across it: a neighbour zone (`boardZones()`), a level of a tree. */
const STEPS: Readonly<Record<StepDirection, readonly [along: number, zone: number, depth: number]>> = {
  prev: [-1, 0, 0],
  next: [1, 0, 0],
  "zone-prev": [0, -1, 0],
  "zone-next": [0, 1, 0],
  outdent: [0, 0, -1],
  indent: [0, 0, 1],
};

function step<Op extends Operation>(
  config: DragConfig<Op>,
  hooks: AnyPlugin,
  state: Dragging<Op>,
  direction: StepDirection,
): DragState<Op> {
  const { layout, hit } = state;
  const current = zoneById(layout, hit?.zoneId) ?? locate(layout, state.source.primary)?.zone;
  if (current === undefined) return state;
  const [by, zoneBy, depthBy] = STEPS[direction];
  let zone = zoneBy === 0 ? current : hooks.across?.(layout, current, zoneBy, state.source);
  let gap = (hit?.gap ?? 0) + by;
  if (zoneBy === 0 && by !== 0) {
    const rows = rowsFor(current.track, state.source.carried);
    if ((gap < 0 || gap > rows.count) && hooks.mainAxisSequence === true) {
      const overflow = hooks.across?.(layout, current, by < 0 ? -1 : 1, state.source);
      if (overflow !== undefined && overflow.axis === current.axis) {
        zone = overflow;
        gap = by < 0 ? rowsFor(overflow.track, state.source.carried).count : 0;
      }
    }
  }
  if (zone === undefined || (depthBy !== 0 && zone.kind !== "tree")) return state;
  return byKeyboard(config, hooks, state, zone, gap, state.depth + depthBy);
}

/** A keyboard hit at `gap` in `zone`: the target is resolved, then the pointer moves onto it. */
function byKeyboard<Op extends Operation>(
  config: DragConfig<Op>,
  hooks: AnyPlugin,
  state: Dragging<Op>,
  zone: Zone,
  gap: number,
  want: number,
): Dragging<Op> {
  const rows = rowsFor(zone.track, state.source.carried);
  const at = Math.min(Math.max(0, gap), rows.count);
  const row = Math.min(at, rows.count - 1);
  const item = row < 0 ? null : { key: rows.key(row), index: rows.index(row), part: at < rows.count ? ("before" as const) : ("after" as const) };
  const resolved = resolve(config, hooks, state, { zoneId: zone.id, gap: at, item }, want);
  const depth = resolved.target?.kind === "gap" ? resolved.target.depth : resolved.depth;
  const pointer = keep(state.pointer, keyboardPointer(config, { ...resolved, depth }, zone) ?? state.pointer);
  return unless(state, { ...resolved, depth, pointer });
}

/** The pointer that puts the preview on the target: the placeholder slot, or the target item. */
function keyboardPointer<Op extends Operation>(config: DragConfig<Op>, state: Dragging<Op>, zone: Zone): Point | null {
  const { source, target } = state;
  if (target === null) return null;
  let main: number;
  let crossShift = 0;
  if (target.kind === "gap") {
    const placeholder = placeholderOf(state);
    if (placeholder === null) return null;
    main = placeholder.start;
    if (zone.kind === "tree") crossShift = (target.depth - source.depth) * zone.indent * (config.rtl === true ? -1 : 1);
  } else {
    main = zone.track.startOf(target.index);
  }
  const { axis, origin } = zone;
  const slot = Math.max(0, Math.min(target.index, zone.track.count - 1));
  const cross = zone.track.count === 0 ? crossOf(origin, axis) : crossOf(slotPosition(zone, slot), axis);
  return along(axis, mainOf(origin, axis) + main + mainOf(source.grab, axis), cross + crossOf(source.grab, axis) + crossShift);
}

/** Applies a hit and depth intent: the gap there, then the operation and the chosen target. */
function resolve<Op extends Operation>(
  config: DragConfig<Op>,
  hooks: AnyPlugin,
  state: Dragging<Op>,
  nextHit: Hit | null,
  depth: number,
): Dragging<Op> {
  const hit = keep(state.hit, nextHit);
  const { source, layout } = state;
  const zone = zoneById(layout, hit?.zoneId);
  let operation: Operation | null = null;
  let chosen: DropTarget | null = null;
  if (hit !== null && zone !== undefined) {
    const rows = rowsFor(zone.track, source.carried);
    const gap: GapTarget | null =
      zone.kind === "tree"
        ? zone.outline.gap(zone, hit.gap, depth, source, new Set(source.carried))
        : listGapTarget(zone, rows, hit.gap);
    if (hooks.choose !== undefined) {
      [operation, chosen] = hooks.choose(config as DragConfig<Operation>, state, gap, hit, zone);
    } else {
      const { modifiers, input } = state;
      operation =
        config.policy === undefined
          ? "move"
          : config.policy({
              modifiers,
              input,
              source,
              gap,
              item: null,
              ...(zone.entity === undefined ? {} : { targetZoneEntity: zone.entity }),
            });
      if (operation !== "move") operation = null;
      chosen = operation && gap;
    }
  }
  return unless(state, { ...state, hit, depth, operation: operation as Op | null, target: keep(state.target, chosen) });
}

/**
 * The gap a pointer drag makes in its own one-lane list: a neighbour gives way once the
 * preview's leading edge passes its midpoint, so half a row of travel swaps two equal rows.
 */
function ownListGap(track: ItemTrack, rows: Rows, home: number, centre: number, half: number): number {
  const ahead = slotHit(track, rows, centre + half, 0, false).gap;
  if (ahead > home) return ahead;
  return Math.min(home, slotHit(track, rows, centre - half, 0, false).gap);
}

/**
 * The gap in a one-lane list the drag entered from elsewhere: the slot under the point, so the
 * space opens where the preview is. Past the last row's midpoint is the end.
 */
function enteredListGap(track: ItemTrack, rows: Rows, main: number): number {
  const { gap, item } = slotHit(track, rows, main, 0);
  if (item === null || item.index === track.count - 1 || rows.hasCarried(item.index)) return gap;
  return main >= track.startOf(item.index + 1) ? rows.rankOf(item.index + 1) : rows.rankOf(item.index);
}

function hitTestRaw(
  layout: DragLayout,
  point: Point,
  previous: Hit | null,
  hysteresis: number,
  carried: Iterable<string>,
  zoneAt: AnyPlugin["zoneAt"] = zoneUnder,
  source?: DragSource,
  zonePoint: Point = point,
): Hit | null {
  const zone = zoneAt(layout, zonePoint, previous, hysteresis, source);
  if (zone === undefined) return null;
  const { axis, track } = zone;
  const rows = Array.isArray(carried) ? rowsFor(track, carried) : rowsOf(track, carried as ReadonlySet<string>);
  const [crossStart, span] = crossSpan(zone);
  const projection = zone.hitPoint === "pointer" ? zonePoint : point;
  const main = mainOf(projection, axis) - mainOf(zone.origin, axis);
  const cross = crossOf(projection, axis) - crossStart;
  const invSpan = span > 0 ? 1 / span : 0;
  const raw = slotHit(track, rows, main, cross * invSpan);
  const own = zone.kind === "list" && track.lanes === 1 && source !== undefined && source.zoneId === zone.id && track.indexOf(source.primary) >= 0;
  const home = own ? rows.rankOf(track.indexOf(source.primary)) : 0;
  const half = own ? sizeAlong(source.size, axis) / 2 : 0;
  const centre = mainOf(point, axis) - mainOf(zone.origin, axis);
  const entered = !own && zone.kind === "list" && track.lanes === 1 && source !== undefined && source.zoneId !== zone.id;
  const gapAt = (byMain: number, byCross: number): number =>
    own
      ? ownListGap(track, rows, home, centre + byMain, half)
      : entered
        ? enteredListGap(track, rows, main + byMain)
        : slotHit(track, rows, main + byMain, (cross + byCross) * invSpan, false).gap;
  let gap = own || entered ? gapAt(0, 0) : raw.gap;
  if (previous?.zoneId === zone.id && previous.gap !== gap && hysteresis > 0) {
    const near = [gapAt(-hysteresis, 0), gapAt(hysteresis, 0), gapAt(0, -hysteresis), gapAt(0, hysteresis)];
    if (previous.gap >= Math.min(...near) && previous.gap <= Math.max(...near)) gap = previous.gap;
  }
  return keep(previous, { zoneId: zone.id, gap, item: raw.item });
}

/**
 * The zone and gap for `point` (the preview centre). Zone ownership uses `zonePoint` (the
 * true pointer during a pointer drag), while slot projection uses `point` unless the zone
 * opts into pointer projection. A gap changes only once the projection point is
 * `hysteresis` px past the midpoint that separates it from the previous gap. `carried` keys
 * are not counted as rows.
 */
export function hitTest(
  layout: DragLayout,
  point: Point,
  previous: Hit | null,
  hysteresis: number,
  carried: ReadonlySet<string> = noKeys,
  zoneAt: AnyPlugin["zoneAt"] = zoneUnder,
  source?: DragSource,
  zonePoint: Point = point,
): Hit | null {
  return hitTestRaw(layout, point, previous, hysteresis, carried, zoneAt, source, zonePoint);
}

const zoneUnder = (layout: DragLayout, point: Point): Zone | undefined =>
  layout.zones.find((zone) => rectContains(zone.frame, point));

/** The drop the current state would make, or null when it would change nothing. */
export function resultOf<Op extends Operation>(state: DragState<Op>): DropResult<Op> | null {
  if (state.phase !== "dragging") return state.phase === "idle" ? null : state.result;
  const { source, target, operation } = state;
  if (target === null || operation === null) return null;
  const targetZone = zoneById(state.layout, target.zoneId);
  const entities = {
    ...(source.entity === undefined ? {} : { sourceEntity: source.entity }),
    ...(targetZone?.entity === undefined ? {} : { targetZoneEntity: targetZone.entity }),
  };
  if (target.kind === "item") {
    const result = target.result as DropResult<Op> | null;
    return result === null ? null : ({ ...result, ...entities } as DropResult<Op>);
  }
  const { ids, from } = source;
  const zone = target.zoneId;
  const to = target.placement;
  const lateral = target.facts?.edge === "beside-start" || target.facts?.edge === "beside-end";
  const unchanged = !lateral && operation === "move" && zone === source.zoneId && from.every((placement) => same(placement, to));
  return unchanged
    ? null
    : ({
        operation,
        zone,
        ids,
        from,
        to,
        depth: target.depth,
        ...entities,
        ...(target.facts === undefined ? {} : { facts: target.facts }),
      } as DropResult<Op>);
}

function spacingAfter(track: ItemTrack, slot: number): number {
  const at = slot + 1 < track.count ? slot : slot - 1;
  return at < 0 ? 0 : Math.max(0, track.startOf(at + 1) - track.startOf(at) - track.sizeOf(at));
}

/** The room a slot takes in a one-lane track: its size and the space to its neighbour. */
const pitchOf = (track: ItemTrack, slot: number): number => track.sizeOf(slot) + spacingAfter(track, slot);

/**
 * Translate for `key` now. Siblings at or after the gap open by the source size; a move
 * closes the carried slots. An item target paints its own shift. Zero outside dragging.
 */
export function shiftOf(state: DragState, key: string): Point {
  if (state.phase !== "dragging") return zero;
  const { source, target, operation, layout } = state;
  if (target === null) return zero;
  const home = locate(layout, key);
  if (home === undefined) return zero;
  const { zone, index } = home;
  if (target.kind === "item") {
    return target.key === key && !source.carried.includes(key) ? target.shift : zero;
  }
  if (target.siblingShifts === false) return zero;
  const { track, axis } = zone;
  const rows = rowsFor(track, source.carried);
  if (rows.hasCarried(index)) return zero;
  const rank = rows.rankOf(index);
  const closes = operation === "move";
  const opens = zone.id === target.zoneId && rank >= target.index;
  if (track.lanes > 1) {
    const visual = (closes ? rank : index) + (opens ? 1 : 0);
    return visual === index || visual >= track.count ? zero : slotDelta(zone, index, zone, visual);
  }
  const primary = track.indexOf(source.primary);
  let shift = opens ? sizeAlong(source.size, axis) + spacingAfter(track, primary < 0 ? 0 : primary) : 0;
  if (closes) {
    for (let i = 0; i < rows.carried.length; i += 1) {
      const slot = rows.carried[i]!;
      if (slot < index) shift -= pitchOf(track, slot);
      else break;
    }
  }
  return shift === 0 ? zero : along(axis, shift, 0);
}

export interface Placeholder {
  readonly zoneId: string;
  readonly index: number;
  readonly depth: number;
  /** Content offset of the opened gap along the zone axis, after a move closes its origin. */
  readonly start: number;
  readonly size: number;
}

/** The opened gap of a move or copy, or null when the target is not a gap. */
export function placeholderOf(state: DragState): Placeholder | null {
  if (state.phase !== "dragging") return null;
  const { source, target, operation, layout } = state;
  if (target?.kind !== "gap" || (operation !== "move" && operation !== "copy")) return null;
  const zone = zoneById(layout, target.zoneId);
  if (zone === undefined) return null;
  const { track } = zone;
  const { count } = track;
  const rows = rowsFor(track, source.carried);
  const closes = operation === "move";
  const at = target.index < rows.count ? rows.index(target.index) : count;
  let start: number;
  if (track.lanes > 1) {
    const visual = closes ? target.index : at;
    start = visual < count ? track.startOf(visual) : track.total;
  } else {
    start = at < count ? track.startOf(at) : count > 0 ? track.startOf(count - 1) + pitchOf(track, count - 1) : 0;
    if (closes) for (const slot of rows.carried) if (slot < at) start -= pitchOf(track, slot);
  }
  return { zoneId: zone.id, index: target.index, depth: target.depth, start, size: sizeAlong(source.size, zone.axis) };
}

/** Whether `key` travels with the drag (dragging or settling). */
export function isDragged(state: DragState, key: string): boolean {
  return state.phase !== "idle" && state.source.carried.includes(key);
}

/** What a zone shows: the preview is over it, the drag started in it, and the operation it would get. */
export function zoneFlags(
  state: DragState,
  zoneId: string,
): { readonly over: boolean; readonly source: boolean; readonly operation: Operation | null } {
  const source = state.phase !== "idle" && state.source.zoneId === zoneId;
  const over = state.phase === "dragging" && state.hit?.zoneId === zoneId;
  return { over, source, operation: over ? state.operation : null };
}
