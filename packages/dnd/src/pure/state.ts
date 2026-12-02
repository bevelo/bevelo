// The drag as data: one reducer advances it, and every preview fact (sibling shifts, the
// placeholder, the drop result) is derived from the state instead of stored beside it. The
// previous hit lives in the state, so hysteresis needs no closure. Placements name keys, so
// a result stays valid against a filtered or virtual view and a move applies idempotently.
//
// @experimental — may change in any minor release.

import type { Axis, ItemTrack, Point, Rect, Size } from "@bevelo/runtime/geometry";
import { expandRect, rectContains, slotAt } from "@bevelo/runtime/geometry";
import { rowsOf } from "./rows";
import type { Rows } from "./rows";
import type { TreeProjection, TreeProjectionSource } from "./tree";

export type Operation = "move" | "copy" | "swap" | "link";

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
  readonly maxDepth?: number;
  /** May `ids` become children of `parentId`? Called during projection; keep it O(1). */
  canNest?(parentId: string | null, ids: readonly string[]): boolean;
}

interface ZoneBase {
  readonly id: string;
  readonly axis: Axis;
  /** Where hits count: the zone box clipped by its scrollers, in viewport coordinates. */
  readonly frame: Rect;
  /** Viewport position of track offset 0; the only thing scrolling changes. */
  readonly origin: Point;
  readonly track: ItemTrack;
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
  /** One past the last visible descendant of the row at `index`. */
  end(track: ItemTrack, depthOf: (key: string) => number, index: number): number;
  /** Where the row at `index` sits by key, skipping carried keys. */
  placement(zone: TreeZone, index: number, carried: ReadonlySet<string>): Placement;
  /** 1-based position of track index `at` among non-carried siblings at `depth`, and their count. */
  siblings(zone: TreeZone, at: number, depth: number, carried: ReadonlySet<string>): { position: number; total: number };
  project(input: {
    readonly track: ItemTrack;
    readonly rules: TreeRules;
    readonly gap: number;
    readonly want: number;
    readonly source: TreeProjectionSource;
  }): TreeProjection | null;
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

export interface GapTarget {
  readonly kind: "gap";
  readonly zoneId: string;
  readonly placement: Placement;
  readonly index: number;
  readonly depth: number;
}
export interface ItemTarget {
  readonly kind: "item";
  readonly zoneId: string;
  readonly key: string;
  readonly index: number;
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
}

export type InputKind = "pointer" | "keyboard";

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
  | { readonly phase: "dropping"; readonly source: DragSource; readonly result: DropResult<Op> | null };

export const idle: DragState<never> = { phase: "idle" };

/** Distributes over Op. A move to the source's own placement yields null (no onDrop). */
export type DropResult<Op extends Operation = Operation> = Op extends "move" | "copy"
  ? {
      readonly operation: Op;
      readonly zone: string;
      readonly ids: readonly string[];
      readonly from: readonly Placement[];
      readonly to: Placement;
      readonly depth: number;
    }
  : Op extends "swap"
    ? {
        readonly operation: "swap";
        readonly zone: string;
        readonly ids: readonly [string];
        readonly from: readonly [Placement];
        readonly with: string;
        readonly withFrom: Placement;
      }
    : {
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
    }
  | { readonly type: "move"; readonly pointer: Point }
  | { readonly type: "layout"; readonly layout: DragLayout }
  | { readonly type: "modifiers"; readonly modifiers: Modifiers }
  | { readonly type: "step"; readonly direction: StepDirection }
  | { readonly type: "drop" }
  | { readonly type: "cancel" }
  | { readonly type: "settled" };

export interface Proposal {
  readonly modifiers: Modifiers;
  readonly input: InputKind;
  readonly source: DragSource;
  /** The gap under the preview, for move and copy. */
  readonly gap: GapTarget | null;
  /** The item under the preview, for swap and link. */
  readonly item: ItemTarget | null;
}

/** Host policy: the operation, or null for "no drop here". The one accept/reject hook. */
export type DropPolicy<Op extends Operation> = (proposal: Proposal) => Op | null;

export interface DragConfig<Op extends Operation> {
  readonly operations: readonly Op[];
  /** Default: `operationFor(modifiers, operations)`. */
  readonly policy?: DropPolicy<Op>;
  /** Pixels a pointer must penetrate a new zone or pass a midpoint; default 8. */
  readonly hysteresis?: number;
  /** Mirrors the indent direction. */
  readonly rtl?: boolean;
}

/**
 * The operation the platform modifiers ask for, when `operations` allows it, else the first
 * operation. Alt with Ctrl or Meta, or Ctrl with Shift, links; Alt or Ctrl copies.
 */
export function operationFor<Op extends Operation>(modifiers: Modifiers, operations: readonly Op[]): Op | null {
  const { alt, ctrl, meta, shift } = modifiers;
  const wanted: Operation | null =
    (alt && (ctrl || meta)) || (ctrl && shift) ? "link" : alt || ctrl ? "copy" : null;
  const allowed = operations.find((op) => op === wanted);
  return allowed ?? operations[0] ?? null;
}

type Dragging<Op extends Operation> = Extract<DragState<Op>, { readonly phase: "dragging" }>;

const DEFAULT_HYSTERESIS = 8;
const zero: Point = { x: 0, y: 0 };
const noKeys: ReadonlySet<string> = new Set();

const mainOf = (point: Point, axis: Axis): number => (axis === "x" ? point.x : point.y);
const crossOf = (point: Point, axis: Axis): number => (axis === "x" ? point.y : point.x);
const along = (axis: Axis, main: number, cross: number): Point =>
  axis === "x" ? { x: main, y: cross } : { x: cross, y: main };
/** The frame's cross-axis start and size. */
const crossSpan = (zone: Zone): [number, number] =>
  zone.axis === "x" ? [zone.frame.y, zone.frame.height] : [zone.frame.x, zone.frame.width];
const lanesOf = (zone: Zone): number => Math.max(1, zone.track.lanes);
const sizeAlong = (size: Size, axis: Axis): number => (axis === "x" ? size.width : size.height);

/** Deep equality over the plain data a state holds: hits, targets, points, modifiers. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  );
}

/** `previous` when `next` says the same thing, so selectors keep their reference. */
const keep = <T>(previous: T, next: T): T => (same(previous, next) ? previous : next);

/** `state` when every field of `next` is the very same value, so an input that changes nothing returns it. */
const unless = <T extends object>(state: T, next: T): T =>
  Object.keys(next).every((key) => next[key as keyof T] === state[key as keyof T]) ? state : next;

/**
 * Pure and total. An input that changes nothing returns the same reference.
 * Pointer input re-hit-tests the preview centre; keyboard steps move over track slots and
 * place the pointer on the target slot. `start` while dragging, `drop` or `cancel` outside
 * dragging, and `settled` outside dropping are ignored.
 */
export function dragReducer<Op extends Operation>(
  config: DragConfig<Op>,
): (state: DragState<Op>, input: DragInput) => DragState<Op> {
  return (state, input) => {
    const { type } = input;
    if (type === "start") return state.phase === "dragging" ? state : (begin(config, input) ?? state);
    if (type === "settled") return state.phase === "dropping" ? idle : state;
    if (state.phase !== "dragging") return state;
    if (type === "drop" || type === "cancel") {
      return { phase: "dropping", source: state.source, result: type === "drop" ? resultOf(state) : null };
    }
    if (type === "move") {
      return state.input !== "pointer" || same(state.pointer, input.pointer)
        ? state
        : byPointer(config, state, input.pointer, state.layout);
    }
    if (type === "modifiers") {
      return same(state.modifiers, input.modifiers)
        ? state
        : resolve(config, { ...state, modifiers: input.modifiers }, state.hit, state.depth);
    }
    if (type === "step") return state.input === "keyboard" ? step(config, state, input.direction) : state;
    const { layout } = input;
    if (layout === state.layout) return state;
    const home = locate(layout, state.source.primary);
    if (home === undefined) return { phase: "dropping", source: state.source, result: null };
    if (state.input === "pointer") return byPointer(config, state, state.pointer, layout);
    const zone = zoneById(layout, state.hit?.zoneId) ?? home.zone;
    return byKeyboard(config, { ...state, layout }, zone, state.hit?.gap ?? 0, state.depth);
  };
}

/** The start input made into a dragging state, or null when the primary is in no zone. */
function begin<Op extends Operation>(
  config: DragConfig<Op>,
  input: Extract<DragInput, { type: "start" }>,
): Dragging<Op> | null {
  const { layout, primary } = input;
  const home = locate(layout, primary);
  if (home === undefined) return null;

  // Every chosen key that is in some zone, in zone then track order; a key inside an earlier
  // root's carried subtree travels with that root instead of becoming one.
  const chosen = input.ids.includes(primary) ? new Set(input.ids) : new Set([primary]);
  const placed: { key: string; zone: Zone; order: number; index: number }[] = [];
  layout.zones.forEach((zone, order) => {
    for (const key of chosen) {
      const index = zone.track.indexOf(key);
      if (index >= 0) {
        chosen.delete(key);
        placed.push({ key, zone, order, index });
      }
    }
  });
  placed.sort((a, b) => a.order - b.order || a.index - b.index);

  const roots: (typeof placed)[number][] = [];
  const carried: string[] = [];
  let height = 0;
  let covered: Zone | undefined;
  let coveredEnd = -1;
  for (const root of placed) {
    const { zone, index } = root;
    if (zone === covered && index < coveredEnd) continue;
    roots.push(root);
    const tree = zone.kind === "tree" ? zone : null;
    covered = zone;
    coveredEnd = tree === null ? index + 1 : tree.outline.end(zone.track, tree.depthOf, index);
    for (let at = index; at < coveredEnd; at += 1) {
      const key = zone.track.keyAt(at);
      carried.push(key);
      if (tree !== null) height = Math.max(height, tree.depthOf(key) - tree.depthOf(root.key));
    }
  }
  const carriedSet = new Set(carried);
  const { zone, index } = home;
  const topLeft = slotPosition(zone, index);
  const lane = crossSpan(zone)[1] / lanesOf(zone);
  const main = zone.track.sizeOf(index);
  const depth = zone.kind === "tree" ? zone.depthOf(primary) : 0;
  const source: DragSource = {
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
  return byPointer(config, start, input.pointer, layout);
}

/** Where `index` sits by key, skipping carried keys. */
function placementOf(zone: Zone, index: number, carried: ReadonlySet<string>): Placement {
  if (zone.kind === "tree") return zone.outline.placement(zone, index, carried);
  const { track } = zone;
  let next = index + 1;
  while (next < track.count && carried.has(track.keyAt(next))) next += 1;
  return { parentId: zone.id, before: next < track.count ? track.keyAt(next) : null };
}

function byPointer<Op extends Operation>(
  config: DragConfig<Op>,
  state: Dragging<Op>,
  pointer: Point,
  layout: DragLayout,
): Dragging<Op> {
  const { source } = state;
  const centre = {
    x: pointer.x - source.grab.x + source.size.width / 2,
    y: pointer.y - source.grab.y + source.size.height / 2,
  };
  const hit = hitTest(layout, centre, state.hit, config.hysteresis ?? DEFAULT_HYSTERESIS, new Set(source.carried));
  const zone = zoneById(layout, hit?.zoneId);
  let depth = source.depth;
  if (zone?.kind === "tree" && zone.indent > 0) {
    const { axis } = zone;
    const levels = Math.round((crossOf(pointer, axis) - crossOf(source.grab, axis) - crossOf(zone.origin, axis)) / zone.indent);
    depth += config.rtl === true ? -levels : levels;
  }
  return resolve(config, { ...state, pointer, layout }, hit, depth);
}

/** Along the track: prev and next. Across it: the neighbour zone of a list, a level of a tree. */
const STEPS: Readonly<Record<StepDirection, readonly [along: number, zone: number, depth: number]>> = {
  prev: [-1, 0, 0],
  next: [1, 0, 0],
  "zone-prev": [0, -1, 0],
  "zone-next": [0, 1, 0],
  outdent: [0, 0, -1],
  indent: [0, 0, 1],
};

function step<Op extends Operation>(config: DragConfig<Op>, state: Dragging<Op>, direction: StepDirection): DragState<Op> {
  const { layout, hit } = state;
  const current = zoneById(layout, hit?.zoneId) ?? locate(layout, state.source.primary)?.zone;
  if (current === undefined) return state;
  const [by, zoneBy, depthBy] = STEPS[direction];
  const zone = layout.zones[layout.zones.indexOf(current) + zoneBy];
  if (zone === undefined || (depthBy !== 0 && zone.kind !== "tree")) return state;
  return byKeyboard(config, state, zone, (hit?.gap ?? 0) + by, state.depth + depthBy);
}

/** A keyboard hit at `gap` in `zone`: the target is resolved, then the pointer moves onto it. */
function byKeyboard<Op extends Operation>(
  config: DragConfig<Op>,
  state: Dragging<Op>,
  zone: Zone,
  gap: number,
  want: number,
): Dragging<Op> {
  const rows = rowsOf(zone.track, new Set(state.source.carried));
  const at = Math.min(Math.max(0, gap), rows.count);
  const row = Math.min(at, rows.count - 1);
  const item = row < 0 ? null : { key: rows.key(row), index: rows.index(row), part: at < rows.count ? ("before" as const) : ("after" as const) };
  const resolved = resolve(config, state, { zoneId: zone.id, gap: at, item }, want);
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
  return along(axis, mainOf(origin, axis) + main + mainOf(source.grab, axis), crossOf(origin, axis) + crossOf(source.grab, axis) + crossShift);
}

/** Applies a hit and depth intent: targets, the policy's operation, and the chosen target. */
function resolve<Op extends Operation>(
  config: DragConfig<Op>,
  state: Dragging<Op>,
  nextHit: Hit | null,
  depth: number,
): Dragging<Op> {
  const hit = keep(state.hit, nextHit);
  const { source, layout } = state;
  const zone = zoneById(layout, hit?.zoneId);
  let operation: Op | null = null;
  let chosen: DropTarget | null = null;
  if (hit !== null && zone !== undefined) {
    const carried = new Set(source.carried);
    const gap = gapTarget(zone, hit.gap, depth, source, carried);
    const item: ItemTarget | null =
      hit.item === null || carried.has(hit.item.key)
        ? null
        : { kind: "item", zoneId: zone.id, key: hit.item.key, index: hit.item.index };
    const { operations, policy } = config;
    const proposed = policy === undefined ? operationFor(state.modifiers, operations) : policy({ modifiers: state.modifiers, input: state.input, source, gap, item });
    if (proposed !== null && operations.includes(proposed) && !(proposed === "swap" && source.ids.length > 1)) {
      operation = proposed;
      chosen = operation === "move" || operation === "copy" ? gap : item;
    }
  }
  return unless(state, { ...state, hit, depth, operation, target: keep(state.target, chosen) });
}

function gapTarget(
  zone: Zone,
  gap: number,
  depth: number,
  source: DragSource,
  carried: ReadonlySet<string>,
): GapTarget | null {
  if (zone.kind === "tree") {
    const projection = zone.outline.project({
      track: zone.track,
      rules: zone,
      gap,
      want: depth,
      source: { ids: source.ids, carried, height: source.height },
    });
    return projection === null
      ? null
      : {
          kind: "gap",
          zoneId: zone.id,
          placement: { parentId: projection.parentId, before: projection.before },
          index: projection.index,
          depth: projection.depth,
        };
  }
  const rows = rowsOf(zone.track, carried);
  return {
    kind: "gap",
    zoneId: zone.id,
    placement: { parentId: zone.id, before: gap < rows.count ? rows.key(gap) : null },
    index: gap,
    depth: 0,
  };
}

/**
 * The zone and gap under `point` (the preview centre). Entering a zone needs `hysteresis` px of
 * penetration while the previous zone is within `hysteresis` px; a gap changes only once the
 * point is `hysteresis` px past the midpoint that separates it from the previous gap.
 * `carried` keys are not counted as rows.
 */
export function hitTest(
  layout: DragLayout,
  point: Point,
  previous: Hit | null,
  hysteresis: number,
  carried: ReadonlySet<string> = noKeys,
): Hit | null {
  const zone = zoneAt(layout, point, previous, hysteresis);
  if (zone === undefined) return null;
  const { axis, track } = zone;
  const rows = rowsOf(track, carried);
  const [crossStart, span] = crossSpan(zone);
  const main = mainOf(point, axis) - mainOf(zone.origin, axis);
  const cross = crossOf(point, axis) - crossStart;
  const at = (mainOffset: number, crossOffset: number) => slotHit(track, rows, mainOffset, span > 0 ? crossOffset / span : 0);
  const raw = at(main, cross);
  let gap = raw.gap;
  if (previous?.zoneId === zone.id && previous.gap !== gap && hysteresis > 0) {
    const samples = [
      at(main - hysteresis, cross).gap,
      at(main + hysteresis, cross).gap,
      at(main, cross - hysteresis).gap,
      at(main, cross + hysteresis).gap,
    ];
    if (previous.gap >= Math.min(...samples) && previous.gap <= Math.max(...samples)) gap = previous.gap;
  }
  return keep(previous, { zoneId: zone.id, gap, item: raw.item });
}

function zoneAt(layout: DragLayout, point: Point, previous: Hit | null, hysteresis: number): Zone | undefined {
  const under = layout.zones.find((zone) => rectContains(zone.frame, point));
  const prior = zoneById(layout, previous?.zoneId);
  if (prior === undefined || under === prior) return under;
  if (under !== undefined && rectContains(expandRect(under.frame, -hysteresis), point)) return under;
  return rectContains(expandRect(prior.frame, hysteresis), point) ? prior : under;
}

/** The gap and item at a content offset. One lane decides by the main axis, lanes by the cross axis. */
function slotHit(track: ItemTrack, rows: Rows, main: number, crossFraction: number): Pick<Hit, "gap" | "item"> {
  if (track.count === 0) return { gap: 0, item: null };
  const slot = slotAt(track, main, crossFraction);
  const size = track.sizeOf(slot);
  const position =
    track.lanes > 1
      ? crossFraction * track.lanes - (slot % track.lanes)
      : size > 0
        ? (main - track.startOf(slot)) / size
        : 0.5;
  const part = position < 1 / 3 ? "before" : position > 2 / 3 ? "after" : "inside";
  const rank = rows.rankOf(slot);
  return {
    gap: rows.carried.includes(slot) || position <= 0.5 ? rank : rank + 1,
    item: { key: track.keyAt(slot), index: slot, part },
  };
}

/** The drop the current state would make, or null when it would change nothing. */
export function resultOf<Op extends Operation>(state: DragState<Op>): DropResult<Op> | null {
  if (state.phase !== "dragging") return state.phase === "idle" ? null : state.result;
  const { source, target, operation } = state;
  if (target === null || operation === null) return null;
  const { ids, from } = source;
  const zone = target.zoneId;
  if (target.kind === "gap") {
    const to = target.placement;
    const unchanged = operation === "move" && zone === source.zoneId && from.every((placement) => same(placement, to));
    return unchanged ? null : narrow<Op>({ operation: operation as "move" | "copy", zone, ids, from, to, depth: target.depth });
  }
  if (operation === "link") return narrow<Op>({ operation, zone, ids, from, onto: target.key });
  const home = zoneById(state.layout, zone);
  if (home === undefined || from.length !== 1) return null;
  return narrow<Op>({
    operation: "swap",
    zone,
    ids: [source.primary],
    from: [from[0]!],
    with: target.key,
    withFrom: placementOf(home, target.index, new Set(source.carried)),
  });
}

/** A result built under an `operation` check, typed for the configured operations. */
function narrow<Op extends Operation>(result: DropResult): DropResult<Op> {
  return result as DropResult<Op>;
}

/** The offset that moves `index`'s slot in `zone` onto slot `to` of `toZone`. */
function slotDelta(zone: Zone, index: number, toZone: Zone, to: number): Point {
  const a = slotPosition(toZone, to);
  const b = slotPosition(zone, index);
  return { x: a.x - b.x, y: a.y - b.y };
}

/**
 * Translate for `key` now. Siblings at or after the gap open by the source size; a move
 * closes the carried slots. A swap target ghosts to the primary's slot. Zero outside dragging.
 */
export function shiftOf(state: DragState, key: string): Point {
  if (state.phase !== "dragging") return zero;
  const { source, target, operation, layout } = state;
  if (target === null || source.carried.includes(key)) return zero;
  const home = locate(layout, key);
  if (home === undefined) return zero;
  const { zone, index } = home;
  if (target.kind === "item") {
    const origin = locate(layout, source.primary);
    return operation !== "swap" || target.key !== key || origin === undefined
      ? zero
      : slotDelta(zone, index, origin.zone, origin.index);
  }
  const { track, axis } = zone;
  const rows = rowsOf(track, new Set(source.carried));
  const rank = rows.rankOf(index);
  const closes = operation === "move";
  const opens = zone.id === target.zoneId && rank >= target.index;
  if (track.lanes > 1) {
    const visual = (closes ? rank : index) + (opens ? 1 : 0);
    return visual === index || visual >= track.count ? zero : slotDelta(zone, index, zone, visual);
  }
  let shift = opens ? sizeAlong(source.size, axis) : 0;
  if (closes) for (const slot of rows.carried) if (slot < index) shift -= track.sizeOf(slot);
  return shift === 0 ? zero : along(axis, shift, 0);
}

/** The slot's viewport position: main from the track, cross from its lane. */
function slotPosition(zone: Zone, index: number): Point {
  const { axis, origin, track } = zone;
  return along(
    axis,
    mainOf(origin, axis) + track.startOf(index),
    crossOf(origin, axis) + (index % lanesOf(zone)) * (crossSpan(zone)[1] / lanesOf(zone)),
  );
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
  const rows = rowsOf(track, new Set(source.carried));
  const closes = operation === "move";
  const at = target.index < rows.count ? rows.index(target.index) : count;
  let start: number;
  if (track.lanes > 1) {
    const visual = closes ? target.index : at;
    start = visual < count ? track.startOf(visual) : track.total;
  } else {
    start = at < count ? track.startOf(at) : count > 0 ? track.startOf(count - 1) + track.sizeOf(count - 1) : 0;
    if (closes) for (const slot of rows.carried) if (slot < at) start -= track.sizeOf(slot);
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

function zoneById(layout: DragLayout, id: string | undefined): Zone | undefined {
  return layout.zones.find((zone) => zone.id === id);
}

function locate(layout: DragLayout, key: string): { zone: Zone; index: number } | undefined {
  for (const zone of layout.zones) {
    const index = zone.track.indexOf(key);
    if (index >= 0) return { zone, index };
  }
  return undefined;
}
