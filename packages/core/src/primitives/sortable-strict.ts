// A strict sortable: the primitive never receives an element. The adapter measures rows, normalizes pointer and keyboard input,
// feeds those facts here, performs the returned focus/capture effects, and
// writes the transform attributes the parts describe.
//
// It covers measurement, pointer capture, controlled reorder, declarative
// transforms, announcements, autoscroll facts, handles and pure modifiers for
// one list. Where the row lands is @bevelo/dnd's drag reducer: it hit-tests the
// measured rows by the midpoint rule and walks them by keyboard steps. Multiple
// containers are ./sortable-board-strict.
//
// @stable

import { carrySelection, dragReducer, idle, noModifiers } from "@bevelo/dnd/state";
import type { DragLayout, DragState } from "@bevelo/dnd/state";
import type { Point, Rect, Size } from "@bevelo/runtime/geometry";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { bindSortableList } from "../bindings/sortable-list";
import { projectBoardLayout } from "./sortable-board-layout";
import { measuredZone, modifiedDelta, placeBlock, pressAnswer, rowKeys } from "./sortable-drag-logic";
import type { DragPress } from "./sortable-drag-logic";

export type PrimitiveSortableStrictOrientation = "vertical" | "horizontal";

/**
 * What a drag modifier sees. `point` is the proposed top-left of the dragged
 * rect, `delta` its travel from the drag's origin, `rect` the rect at `point`,
 * `viewport` the adapter's measurement. `bounds` is passed through for custom
 * modifiers.
 */
export interface PrimitiveSortableModifierState {
  readonly point: Point;
  readonly delta: Point;
  readonly rect: Rect;
  readonly viewport: Size;
  readonly bounds?: Rect;
}

/** A pure transform of a proposed drag position; it returns where the rect should sit. Chains fold in order. */
export type PrimitiveSortableModifier = (state: PrimitiveSortableModifierState) => Point;

/** One row geometry measured by the adapter. */
export interface PrimitiveSortableStrictMeasurement {
  readonly id: string;
  readonly rect: Rect;
}

export interface PrimitiveSortableStrictAnnouncementDetail {
  readonly activeId: string;
  readonly overId?: string;
  /** 1-based prospective position of the active row. */
  readonly position: number;
  readonly count: number;
  readonly order: readonly string[];
}

export type PrimitiveSortableStrictAnnouncement = (
  detail: PrimitiveSortableStrictAnnouncementDetail,
) => string | undefined;

export interface PrimitiveSortableStrictAnnouncements {
  readonly lift?: PrimitiveSortableStrictAnnouncement;
  readonly move?: PrimitiveSortableStrictAnnouncement;
  readonly drop?: PrimitiveSortableStrictAnnouncement;
  readonly cancel?: PrimitiveSortableStrictAnnouncement;
}

export type PrimitiveSortableStrictOptions = {
  /** The row ids in rendered order; the host owns this order. */
  items?: readonly string[];
  /** Called once when a drag settles on a different order. */
  onSortChange?: (ids: string[]) => void;
  /** Enables selection-aware dragging. The host owns the selection; the primitive freezes the dragged set when a press starts. */
  multiSelect?: boolean;
  /** The host's selected row ids. Selecting is host state; this is read as a plain fact. */
  selectedIds?: readonly string[];
  /** Called when a press on an unselected row collapses the selection to that row. */
  onSelectionChange?: (ids: string[]) => void;
  /** Screen-reader copy for lift/move/drop/cancel. The adapter owns the live region. */
  announcements?: PrimitiveSortableStrictAnnouncements;
  /** Pure drag-position constraints, applied before collision and ordering. */
  modifiers?: readonly PrimitiveSortableModifier[];
  /** Whether displaced rows animate between slots. */
  animateGaps?: boolean;
  /** Duration of displaced-row gap motion. */
  gapDurationMs?: number;
  /** Adapter-supplied reduced-motion fact; true makes gap/glide motion instant. */
  reducedMotion?: boolean;
  /** Edge scrolling while a pointer drag is active; the root binding performs it. */
  autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number };
  orientation?: PrimitiveSortableStrictOrientation;
  activationDistance?: number;
  /** How long the adapter waits before settling a drop; the primitive owns no timer. */
  settleDurationMs?: number;
  /** How long a committed arrangement is held while the host owes the order, in milliseconds. */
  patienceMs?: number;
  /** Hold time that can activate a drag; the adapter supplies the held-point tick. */
  activationDelayMs?: number;
  /** Pointer drift tolerated while waiting for that hold time. */
  activationDelayTolerance?: number;
  /** When true, only a press the adapter marks as landing on the row's handle may start a pointer drag. */
  handleOnly?: boolean;
  disabled?: boolean;
  label?: string;
  id?: string;
  idSeed?: string;
  keyboardInstructions?: string;
};

export type PrimitiveSortableStrictState = {
  phase: "idle" | "pending" | "dragging" | "settling";
  activeId: string | undefined;
  /** The rows travelling with the active row, frozen when the press started. Empty while idle. */
  draggingIds: readonly string[];
  overId: string | undefined;
  focusedId: string | undefined;
  delta: Point;
  /** Scroll the layout took underneath a pointer drag; rendering adds it to delta. */
  compensation: Point;
  input: "pointer" | "keyboard" | undefined;
  order: readonly string[];
  layout: readonly PrimitiveSortableStrictMeasurement[];
  instructionsId: string;
  announcement: string | undefined;
  /**
   * The drop's committed arrangement, frozen while the host still owes the
   * order. Decoupled from phase: the list reads idle, but the rows stay in
   * their prospective positions until the host adopts or patience expires.
   */
  held: {
    readonly order: readonly string[];
    readonly hostOrder: readonly string[];
    readonly activeId: string;
    readonly draggingIds: readonly string[];
    readonly delta: Point;
    readonly overId: string | undefined;
    readonly layout: readonly PrimitiveSortableStrictMeasurement[];
  } | undefined;
  /** Bumped even when the same sentence repeats, so the adapter can rewrite the live region. */
  announcementToken: number;
};

export interface PrimitiveSortableStrictPointerInput {
  readonly id?: string;
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly atTime: number;
  /** Mouse button from the platform event; only the primary button starts a drag. */
  readonly button?: number;
  /** Whether the platform says this is the primary pointer of its type. */
  readonly isPrimary?: boolean;
  /** Whether the adapter found the press target inside this row's drag handle. */
  readonly handle?: boolean;
  readonly pointerType?: string;
}

export interface PrimitiveSortableStrictKeyInput {
  readonly key: string;
  readonly id?: string;
  readonly shiftKey?: boolean;
  readonly atTime: number;
}

export interface PrimitiveSortableStrictEffects {
  readonly preventDefault: boolean;
  readonly capturePointer: boolean;
  readonly releasePointer: boolean;
  readonly focusItem?: string;
  /** Ask the adapter to call `settle()` after this many milliseconds. */
  readonly settleAfterMs?: number;
}

export interface PrimitiveSortableStrictApi {
  /** Replaces the adapter-measured row geometry. */
  setLayout(items: readonly PrimitiveSortableStrictMeasurement[]): void;
  /** Replaces the adapter-measured viewport used by viewport-aware modifiers. */
  setViewport(size: Size): void;
  pointerDown(input: PrimitiveSortableStrictPointerInput): PrimitiveSortableStrictEffects;
  pointerMove(input: PrimitiveSortableStrictPointerInput): PrimitiveSortableStrictEffects;
  pointerUp(input: PrimitiveSortableStrictPointerInput): PrimitiveSortableStrictEffects;
  pointerCancel(input: PrimitiveSortableStrictPointerInput): PrimitiveSortableStrictEffects;
  keyDown(input: PrimitiveSortableStrictKeyInput): PrimitiveSortableStrictEffects;
  /** Settles a dropped drag after the adapter's timer or motion ends. */
  settle(): void;
  /** A row received DOM focus; the roving tab stop follows it. */
  focusIn(input: { readonly id?: string }): void;
  order(): string[];
  cancel(): void;
}

const ORIGIN: Point = { x: 0, y: 0 };
const LIST_ZONE = "list";
const DEFAULT_KEYBOARD_INSTRUCTIONS =
  "Press Space or Enter to lift an item, use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.";
const INSTRUCTIONS_STYLE =
  "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap";

const NO_EFFECTS: PrimitiveSortableStrictEffects = {
  preventDefault: false,
  capturePointer: false,
  releasePointer: false,
};

function itemsOf(options: PrimitiveSortableStrictOptions): readonly string[] {
  return Array.isArray(options.items) ? options.items : [];
}

function orientationOf(options: PrimitiveSortableStrictOptions): PrimitiveSortableStrictOrientation {
  return options.orientation === "horizontal" ? "horizontal" : "vertical";
}

function instructionsIdOf(options: PrimitiveSortableStrictOptions): string {
  const host = options.id ?? "";
  if (host !== "") return host + "-instructions";
  return generateId("strict-sortable-instructions", options.idSeed);
}

function itemAt(options: PrimitiveSortableStrictOptions, index: number | undefined): string | undefined {
  return itemsOf(options)[index ?? 0];
}

function rovingStop(ids: readonly string[], focused: string | undefined): string | undefined {
  if (focused !== undefined && ids.includes(focused)) return focused;
  return ids[0];
}

function focusStep(key: string, orientation: PrimitiveSortableStrictOrientation): number {
  if (orientation === "vertical") {
    if (key === "ArrowDown") return 1;
    if (key === "ArrowUp") return -1;
    return 0;
  }
  if (key === "ArrowRight") return 1;
  if (key === "ArrowLeft") return -1;
  return 0;
}

function isDragActivationKey(key: string): boolean {
  return key === " " || key === "Spacebar" || key === "Space" || key === "Enter";
}

function sameIds(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

function sameMeasurements(
  first: readonly PrimitiveSortableStrictMeasurement[],
  second: readonly PrimitiveSortableStrictMeasurement[],
): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1) {
    const a = first[index];
    const b = second[index];
    if (a === undefined || b === undefined) return false;
    if (
      a.id !== b.id ||
      a.rect.x !== b.rect.x ||
      a.rect.y !== b.rect.y ||
      a.rect.width !== b.rect.width ||
      a.rect.height !== b.rect.height
    ) {
      return false;
    }
  }
  return true;
}

function effects(
  preventDefault: boolean,
  capturePointer: boolean,
  releasePointer: boolean,
  focusItem?: string,
): PrimitiveSortableStrictEffects {
  return {
    preventDefault,
    capturePointer,
    releasePointer,
    ...(focusItem === undefined ? {} : { focusItem }),
  };
}

function validSelection(
  selectedIds: readonly string[] | undefined,
  ids: readonly string[],
): readonly string[] {
  if (!Array.isArray(selectedIds)) return [];
  const known = new Set(ids);
  return ids.filter((id) => known.has(id) && selectedIds.includes(id));
}

function travellingFor(
  options: PrimitiveSortableStrictOptions,
  activeId: string,
): readonly string[] {
  const ids = itemsOf(options);
  if (options.multiSelect !== true) return [activeId];
  const selected = validSelection(options.selectedIds, ids);
  if (!selected.includes(activeId)) return [activeId];
  return ids.filter((id) => selected.includes(id));
}
const shiftCache = new WeakMap<readonly string[], WeakMap<readonly PrimitiveSortableStrictMeasurement[], Map<string, Point>>>();

/**
 * Where each measured row moves for a prospective order: the rows repacked in that order,
 * each keeping its own size. Rows the adapter has not measured take no slot, so a virtual
 * window shifts its rendered rows among themselves.
 */
function shiftsFor(
  ids: readonly string[],
  order: readonly string[],
  layout: readonly PrimitiveSortableStrictMeasurement[],
): ReadonlyMap<string, Point> {
  let byLayout = shiftCache.get(order);
  if (byLayout === undefined) {
    byLayout = new WeakMap();
    shiftCache.set(order, byLayout);
  }
  const cached = byLayout.get(layout);
  if (cached !== undefined) return cached;
  const shifts = new Map<string, Point>();
  const first = layout[0];
  if (first !== undefined) {
    const measured = new Set(layout.map((item) => item.id));
    const projection = projectBoardLayout(
      [{ id: "list", items: ids.filter((id) => measured.has(id)) }],
      [{ id: "list", items: order.filter((id) => measured.has(id)) }],
      [{ id: "list", rect: first.rect, items: layout }],
    );
    for (const item of layout) {
      const projected = projection.rects.get(item.id);
      if (projected !== undefined) shifts.set(item.id, { x: projected.x - item.rect.x, y: projected.y - item.rect.y });
    }
  }
  byLayout.set(layout, shifts);
  return shifts;
}

function transformFor(
  id: string,
  state: PrimitiveSortableStrictState,
  options: PrimitiveSortableStrictOptions,
): Point | undefined {
  // A held arrangement is the drop's frozen prospective state: the phase reads
  // idle, yet the rows keep their positions until the host adopts or patience
  // expires. During a gesture the live state drives instead.
  const held = state.phase === "idle" ? state.held : undefined;
  if (state.phase !== "dragging" && state.phase !== "settling" && held === undefined) return undefined;
  const activeId = state.activeId ?? held?.activeId;
  if (activeId === undefined) return undefined;
  const ids = itemsOf(options);
  if (!ids.includes(activeId)) return undefined;
  const cargo = held?.draggingIds ?? state.draggingIds;
  if (id === activeId || cargo.includes(id)) {
    if (held !== undefined) return held.delta;
    return {
      x: state.delta.x + state.compensation.x,
      y: state.delta.y + state.compensation.y,
    };
  }
  const layout = held?.layout ?? state.layout;
  if (!layout.some((item) => item.id === id)) return undefined;
  return shiftsFor(ids, held?.order ?? state.order, layout).get(id) ?? ORIGIN;
}
function compensationFor(
  activeId: string | undefined,
  activationRect: Rect | undefined,
  layout: readonly PrimitiveSortableStrictMeasurement[],
): Point {
  if (activeId === undefined || activationRect === undefined) return ORIGIN;
  const fresh = layout.find((item) => item.id === activeId)?.rect;
  if (fresh === undefined) return ORIGIN;
  return { x: activationRect.x - fresh.x, y: activationRect.y - fresh.y };
}

function landingDeltaFor(
  activeId: string | undefined,
  order: readonly string[],
  layout: readonly PrimitiveSortableStrictMeasurement[],
  activationRect: Rect | undefined,
): Point | undefined {
  if (activeId === undefined) return undefined;
  const position = order.indexOf(activeId);
  const target = layout[position]?.rect;
  if (position < 0 || target === undefined) return undefined;
  const base = activationRect ?? layout.find((item) => item.id === activeId)?.rect;
  if (base === undefined) return undefined;
  return { x: target.x - base.x, y: target.y - base.y };
}

function positionIn(order: readonly string[], id: string | undefined): number {
  if (id === undefined) return 0;
  const index = order.indexOf(id);
  return index < 0 ? 0 : index + 1;
}

function defaultAnnouncement(
  kind: keyof PrimitiveSortableStrictAnnouncements,
  detail: PrimitiveSortableStrictAnnouncementDetail,
): string {
  if (kind === "lift") return `${detail.activeId} lifted.`;
  if (kind === "move") return `${detail.activeId} moved to position ${detail.position} of ${detail.count}.`;
  if (kind === "drop") return `${detail.activeId} dropped at position ${detail.position} of ${detail.count}.`;
  return `Dragging cancelled. ${detail.activeId} returned to its original position.`;
}

function announcementFor(
  options: PrimitiveSortableStrictOptions,
  kind: keyof PrimitiveSortableStrictAnnouncements,
  activeId: string | undefined,
  overId: string | undefined,
  order: readonly string[],
): string | undefined {
  if (activeId === undefined) return undefined;
  const detail: PrimitiveSortableStrictAnnouncementDetail = {
    activeId,
    ...(overId === undefined ? {} : { overId }),
    position: positionIn(order, activeId),
    count: order.length,
    order,
  };
  const custom = options.announcements?.[kind];
  if (custom !== undefined) return custom(detail);
  return defaultAnnouncement(kind, detail);
}

export const sortableStrictPrimitive = definePrimitive<
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
  PrimitiveSortableStrictApi
>({
  name: "sortable-strict",
  defaults: {
    items: [],
    multiSelect: false,
    selectedIds: [],
    orientation: "vertical",
    activationDistance: 4,
    settleDurationMs: 0,
    activationDelayMs: 0,
    handleOnly: false,
    animateGaps: true,
    gapDurationMs: 120,
    disabled: false,
    label: "",
    id: "",
    keyboardInstructions: DEFAULT_KEYBOARD_INSTRUCTIONS,
  },
  options: {
    items: "list",
    onSortChange: "callback",
    multiSelect: "boolean",
    selectedIds: "list",
    onSelectionChange: "callback",
    announcements: "value",
    modifiers: "list",
    orientation: "string",
    activationDistance: "number",
    settleDurationMs: "number",
    patienceMs: "number",
    activationDelayMs: "number",
    activationDelayTolerance: "number",
    handleOnly: "boolean",
    animateGaps: "boolean",
    gapDurationMs: "number",
    reducedMotion: "boolean",
    autoScroll: "value",
    disabled: "boolean",
    label: "string",
    id: "id",
    idSeed: "string",
    keyboardInstructions: "string",
  },
  state: (options) => ({
    phase: "idle",
    activeId: undefined,
    draggingIds: [],
    overId: undefined,
    focusedId: itemsOf(options)[0],
    delta: ORIGIN,
    compensation: ORIGIN,
    input: undefined,
    order: itemsOf(options),
    layout: [],
    held: undefined,
    instructionsId: instructionsIdOf(options),
    announcement: undefined,
    announcementToken: 0,
  }),
  sync: (options, state) => {
    const ids = itemsOf(options);
    return {
      focusedId:
        state.focusedId !== undefined && ids.includes(state.focusedId) ? state.focusedId : ids[0],
      ...(state.phase === "idle" ? { order: ids } : {}),
      // Adoption ends the hold, and so does any other reorder: the snapshot
      // is measured against the host order it was taken from, and once that
      // order moves the arrangement has nothing left to bridge.
      ...(state.held !== undefined && !sameIds(ids, state.held.hostOrder) ? { held: undefined } : {}),
    };
  },  api: ({ get, set, options, emit }) => {
    /** The active row's activation-time slot. Fresh measurements move under a
     * scroll; this pinned rect is what the pointer delta is measured against. */
    let activationRect: Rect | undefined;
    /** The channel whose normalized input is driving the current gesture. */
    let lastChannel: "pointer" | "keyboard" | undefined;
    /** The selection frozen for the current press. It is deliberately independent
     * of host selection updates after the press starts. */
    let travelling: readonly string[] = [];
    /** Plain viewport facts supplied by the adapter; Infinity makes viewport
     * modifiers inert until a client measurement exists (SSR included). */
    let viewport: Size = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
    /** A pointer press waiting for its activation distance or hold. */
    let press: DragPress | undefined;
    /** Where the pointer driving the drag went down; deltas count from here. */
    let pressOrigin: Point = ORIGIN;
    let pointerId: number | undefined;
    /** The drag as @bevelo/dnd's reducer holds it: hit, target and phase. */
    let drag: DragState<"move"> = idle;
    /** The reducer pointer at lift. */
    let liftPointer: Point = ORIGIN;
    /** The gap the drag started over; a target there is no move. */
    let home: number | undefined;
    /** Whether the drag has travelled since lift; until then there is no over row. */
    let moved = false;
    /** The constrained pointer travel of a pointer drag. */
    let pointerDelta: Point = ORIGIN;
    let version = 0;

    const reduce = dragReducer<"move">({ plugins: [{ carry: carrySelection }] });
    const axis = (): "x" | "y" => (orientationOf(options()) === "horizontal" ? "x" : "y");

    const phaseNow = (): PrimitiveSortableStrictState["phase"] =>
      press !== undefined
        ? "pending"
        : drag.phase === "dragging"
          ? "dragging"
          : drag.phase === "dropping"
            ? "settling"
            : "idle";
    const activeNow = (): string | undefined => press?.id ?? (drag.phase === "idle" ? undefined : drag.source.primary);

    /** The zone the reducer hit-tests. A row a virtual list unmounted mid-drag keeps its last slot. */
    const layoutOf = (measurements: readonly PrimitiveSortableStrictMeasurement[]): DragLayout => {
      const active = activeNow();
      const rows = active === undefined || activationRect === undefined || measurements.some((item) => item.id === active)
        ? measurements
        : [...measurements, { id: active, rect: activationRect }];
      version += 1;
      return { zones: [measuredZone({ id: LIST_ZONE, axis: axis(), rows, order: itemsOf(options()), version })] };
    };

    /** The order the current target asks for: the travelling block before the row at the gap. */
    const orderOf = (state: DragState<"move">): readonly string[] => {
      const ids = itemsOf(options());
      if (state.phase !== "dragging" || state.target?.kind !== "gap" || state.target.index === home) return ids;
      const zone = state.layout.zones[0];
      if (zone === undefined || zone.kind !== "list") return ids;
      const rows = rowKeys(zone, new Set(state.source.carried));
      const before = rows[state.target.index];
      const after = rows[rows.length - 1];
      return placeBlock(ids, travelling, before !== undefined ? { before } : after !== undefined ? { after } : {});
    };

    const deltaNow = (): Point => {
      if (drag.phase !== "dragging") return ORIGIN;
      if (drag.input === "pointer") return pointerDelta;
      return { x: drag.pointer.x - liftPointer.x, y: drag.pointer.y - liftPointer.y };
    };

    const publish = (): void => {
      const previous = get();
      const now = phaseNow();
      const was = previous.phase;
      const activeId = activeNow();
      const order = now === "dragging" ? orderOf(drag) : now === "settling" ? previous.order : itemsOf(options());
      const position = activeId === undefined ? -1 : order.indexOf(activeId);
      const overId = now === "dragging"
        ? (moved && position >= 0 ? itemsOf(options())[position] : undefined)
        : now === "settling" ? previous.overId : undefined;
      const patch: Partial<PrimitiveSortableStrictState> = {
        phase: now,
        activeId,
        draggingIds: now === "idle" ? [] : travelling,
        overId,
        delta: now === "dragging" ? deltaNow() : now === "settling" ? previous.delta : ORIGIN,
        compensation: compensationFor(activeId, activationRect, previous.layout),
        input: now === "idle" ? undefined : lastChannel,
        order,
      };

      const previousPosition = positionIn(previous.order, activeId);
      const nextPosition = positionIn(order, activeId);
      let kind: keyof PrimitiveSortableStrictAnnouncements | undefined;
      if (was !== "dragging" && now === "dragging") {
        kind = "lift";
        // A new gesture supersedes whatever the last drop left held.
        patch.held = undefined;
      }
      else if (was === "dragging" && now === "dragging" && previousPosition !== nextPosition) kind = "move";
      else if (was === "dragging" && now === "settling") kind = "drop";
      else if (was === "dragging" && now === "idle") kind = "cancel";
      if (now === "settling" && was === "dragging") {
        const landing = landingDeltaFor(activeId, order, previous.layout, activationRect);
        if (landing !== undefined) patch.delta = landing;
        // The commit is a fact of the drop, not of the settle: the host learns
        // the order now, and the held arrangement bridges until its adoption.
        if (!sameIds(order, itemsOf(options()))) {
          emit("onSortChange", [...order]);
        }
      }

      if (kind !== undefined) {
        const announcementActiveId = kind === "cancel" && activeId === undefined ? previous.activeId : activeId;
        const message = announcementFor(options(), kind, announcementActiveId, overId, order);
        if (message !== undefined && message !== "") {
          patch.announcement = message;
          patch.announcementToken = previous.announcementToken + 1;
        }
      }
      set(patch);
    };

    /** Lifts the frozen cargo with the reducer; false when the row is in no measured slot. */
    const lift = (id: string, input: "pointer" | "keyboard", pointer: Point): boolean => {
      const next = reduce(idle, {
        type: "start",
        ids: travelling,
        primary: id,
        input,
        pointer,
        layout: layoutOf(get().layout),
        modifiers: noModifiers,
      });
      if (next.phase !== "dragging") return false;
      drag = next;
      liftPointer = pointer;
      home = next.hit?.gap;
      moved = false;
      pointerDelta = ORIGIN;
      return true;
    };

    const movePointer = (point: Point): void => {
      const raw = { x: point.x - pressOrigin.x, y: point.y - pressOrigin.y };
      const base = activationRect ?? { x: 0, y: 0, width: 0, height: 0 };
      pointerDelta = modifiedDelta(options().modifiers ?? [], base, raw, viewport);
      // Only travel along the list picks a slot; the cross axis stays on the row so a
      // sideways drag never leaves the one zone there is.
      const along = axis() === "y"
        ? { x: liftPointer.x, y: liftPointer.y + pointerDelta.y }
        : { x: liftPointer.x + pointerDelta.x, y: liftPointer.y };
      drag = reduce(drag, { type: "move", pointer: along });
      moved = true;
    };

    const endGesture = (): void => {
      press = undefined;
      pointerId = undefined;
      activationRect = undefined;
      travelling = [];
      lastChannel = undefined;
      home = undefined;
      moved = false;
      pointerDelta = ORIGIN;
    };

    const completeDrop = (): Pick<PrimitiveSortableStrictEffects, "settleAfterMs"> => {
      if (drag.phase !== "dropping") {
        // The patience timer's path: the host never adopted, so the held
        // arrangement is dropped and the rows snap back to the order on screen.
        if (get().held !== undefined) {
          set({ held: undefined });
        }
        return {};
      }
      const snapshot = get();
      const committed = [...snapshot.order];
      const hostOrder = itemsOf(options());
      drag = reduce(drag, { type: "settled" });
      endGesture();
      publish();
      if (sameIds(committed, hostOrder)) {
        set({ order: hostOrder, delta: ORIGIN, activeId: undefined, draggingIds: [], overId: undefined, held: undefined });
        return {};
      }
      // The host owes the order: the phase reads idle and the commit is already
      // reported, but the rows keep their prospective arrangement until the
      // adoption lands or the patience runs out.
      const active = snapshot.activeId;
      set({
        order: hostOrder,
        delta: ORIGIN,
        overId: undefined,
        activeId: undefined,
        draggingIds: [],
        ...(active === undefined
          ? { held: undefined }
          : {
              held: {
                order: committed,
                hostOrder,
                activeId: active,
                draggingIds: snapshot.draggingIds,
                delta: snapshot.delta,
                overId: snapshot.overId,
                layout: snapshot.layout,
              },
            }),
      });
      const patience = options().patienceMs ?? 500;
      return patience > 0 ? { settleAfterMs: patience } : {};
    };

    /** Ends a drop now for a zero duration, or asks the adapter for the wait. */
    const settleEffect = (): Pick<PrimitiveSortableStrictEffects, "settleAfterMs"> => {
      if (drag.phase !== "dropping") return {};
      const duration = options().settleDurationMs ?? 0;
      if (!(duration > 0)) {
        return completeDrop();
      }
      return { settleAfterMs: duration };
    };

    const prepareTravelling = (id: string): void => {
      if (!itemsOf(options()).includes(id)) return;
      // Measurability is part of cargo eligibility. A virtual row can be in the
      // host's selection and in the data order without being draggable in this
      // gesture; moving it anyway would create invisible cargo and a commit the
      // user could not see or aim.
      const measured = new Set(get().layout.map((item) => item.id));
      travelling = travellingFor(options(), id).filter((travellingId) => measured.has(travellingId));
      if (
        options().multiSelect === true &&
        !validSelection(options().selectedIds, itemsOf(options())).includes(id)
      ) {
        emit("onSelectionChange", [id]);
      }
      set({ draggingIds: travelling });
    };

    const abandon = (): void => {
      const wasDragging = drag.phase === "dragging";
      if (wasDragging) drag = reduce(reduce(drag, { type: "cancel" }), { type: "settled" });
      else if (drag.phase === "dropping") drag = reduce(drag, { type: "settled" });
      endGesture();
      publish();
      set({
        order: itemsOf(options()),
        delta: ORIGIN,
        compensation: ORIGIN,
        input: undefined,
        activeId: undefined,
        draggingIds: [],
        overId: undefined,
      });
    };

    return {
      setLayout(measurements) {
        if (sameMeasurements(get().layout, measurements)) return;
        set({
          layout: measurements,
          compensation: compensationFor(activeNow(), activationRect, measurements),
        });
        if (drag.phase === "dragging") {
          drag = reduce(drag, { type: "layout", layout: layoutOf(measurements) });
          publish();
        }
      },
      setViewport(size) {
        viewport = size;
      },
      pointerDown(input) {
        if (
          options().disabled === true ||
          input.id === undefined ||
          (input.button !== undefined && input.button !== 0) ||
          input.isPrimary === false ||
          (options().handleOnly === true && input.handle !== true)
        ) {
          return NO_EFFECTS;
        }
        // A second press belongs to the platform's next gesture, not to the drag
        // already in flight. Ignoring it here is what keeps multi-touch input
        // from replacing the frozen cargo underneath the active pointer.
        if (phaseNow() !== "idle") return NO_EFFECTS;
        // Without a rect the press is only a click, so it must not freeze
        // selection or leave dragging state behind on a row that can never lift.
        const rect = get().layout.find((item) => item.id === input.id)?.rect;
        if (rect === undefined || !itemsOf(options()).includes(input.id)) return NO_EFFECTS;
        set({ focusedId: input.id });
        prepareTravelling(input.id);
        lastChannel = "pointer";
        pointerId = input.pointerId;
        pressOrigin = { x: input.clientX, y: input.clientY };
        press = { id: input.id, pointerId: input.pointerId, origin: pressOrigin, at: input.atTime };
        activationRect = rect;
        publish();
        return effects(true, true, false, input.id);
      },
      pointerMove(input) {
        if (pointerId === undefined || input.pointerId !== pointerId) return effects(false, false, false);
        const point = { x: input.clientX, y: input.clientY };
        if (press !== undefined) {
          const answer = pressAnswer(press, point, input.atTime, {
            distance: options().activationDistance ?? 4,
            delayMs: options().activationDelayMs ?? 0,
            ...(options().activationDelayTolerance === undefined
              ? {}
              : { tolerance: options().activationDelayTolerance }),
          });
          if (answer === "wait") return NO_EFFECTS;
          const id = press.id;
          press = undefined;
          if (answer === "abandon" || !lift(id, "pointer", pressOrigin)) {
            endGesture();
            publish();
            return NO_EFFECTS;
          }
          // The lift is announced before the activating sample moves the row.
          publish();
        }
        if (drag.phase === "dragging" && drag.input === "pointer") movePointer(point);
        publish();
        return effects(drag.phase === "dragging", false, false);
      },
      pointerUp(input) {
        if (pointerId === undefined || input.pointerId !== pointerId) return NO_EFFECTS;
        const hadPress = activeNow() !== undefined;
        if (press !== undefined) {
          endGesture();
          publish();
          return effects(false, false, hadPress);
        }
        if (drag.phase === "dragging") drag = reduce(drag, { type: "drop" });
        pointerId = undefined;
        publish();
        return { ...effects(false, false, hadPress), ...settleEffect() };
      },
      pointerCancel(input) {
        if (pointerId !== undefined && input.pointerId !== pointerId) return NO_EFFECTS;
        const hadPress = activeNow() !== undefined;
        abandon();
        return effects(false, false, hadPress);
      },
      keyDown(input) {
        if (options().disabled === true) return NO_EFFECTS;
        const active = activeNow() !== undefined;
        const orientation = orientationOf(options());

        // Escape is a drag-level cancel whichever input lifted the row.
        if (active && (input.key === "Escape" || input.key === "Esc")) {
          this.cancel();
          return effects(true, false, false);
        }

        if (!active) {
          const step = focusStep(input.key, orientation);
          if (step !== 0) {
            const ids = itemsOf(options());
            const current = rovingStop(ids, get().focusedId);
            const index = current === undefined ? -1 : ids.indexOf(current);
            const next = ids[Math.min(ids.length - 1, Math.max(0, index + step))];
            if (next !== undefined) {
              set({ focusedId: next });
              return effects(true, false, false, next);
            }
          }
        }

        const activation = isDragActivationKey(input.key);
        const used = activation || input.key === "Escape" || input.key === "Esc" || focusStep(input.key, orientation) !== 0;
        if (!active) {
          const rect = input.id === undefined ? undefined : get().layout.find((item) => item.id === input.id)?.rect;
          if (!activation || input.id === undefined || rect === undefined) return effects(used, false, false);
          prepareTravelling(input.id);
          lastChannel = "keyboard";
          activationRect = rect;
          // The keyboard holds the row by its centre, so each step puts it on the target slot.
          if (!lift(input.id, "keyboard", { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })) {
            endGesture();
            set({ draggingIds: [] });
            return effects(used, false, false);
          }
          publish();
          // A keyboard lift owns focus for the drag's life: the row is the
          // interaction's target, and a host that re-renders rows mid-drag must
          // not strand focus on the body.
          return effects(true, false, false, input.id);
        }

        if (drag.phase !== "dragging" || drag.input !== "keyboard") return effects(false, false, false);
        if (activation) {
          drag = reduce(drag, { type: "drop" });
          publish();
          return { ...effects(true, false, false), ...settleEffect() };
        }
        const step = focusStep(input.key, orientation);
        if (step === 0) return effects(false, false, false);
        drag = reduce(drag, { type: "step", direction: step > 0 ? "next" : "prev" });
        moved = true;
        publish();
        return effects(true, false, false);
      },
      settle() {
        return completeDrop();
      },
      focusIn(input) {
        const id = input.id;
        if (id !== undefined && itemsOf(options()).includes(id)) {
          set({ focusedId: id });
        }
      },
      order() {
        return [...get().order];
      },
      cancel() {
        abandon();
      },
    };
  },
  slots: (_state, _options) => {
    return {
      root: {
        tag: "div",
        role: "list",
        selects: (current, opts) => [
          current.phase,
          current.activeId,
          current.overId,
          orientationOf(opts),
          opts.disabled === true,
          opts.label,
        ],
        bind: (el, ctx) => bindSortableList(el, ctx),
        state: (current, opts) => ({
          phase: current.phase,
          activeId: current.activeId,
          overId: current.overId,
          order: current.order,
          orientation: orientationOf(opts),
          disabled: opts.disabled === true,
        }),
        attrs: (current, opts): Record<string, AttrValue> => ({
          role: "list",
          "data-sortable-list": "",
          "aria-label": opts.label === undefined || opts.label === "" ? undefined : opts.label,
          "aria-describedby": current.instructionsId,
          "data-state": current.phase,
          "data-orientation": orientationOf(opts),
          "data-disabled": opts.disabled === true ? "" : undefined,
        }),
      },
      instructions: {
        tag: "div",
        state: (current, opts) => ({
          text: opts.keyboardInstructions ?? DEFAULT_KEYBOARD_INSTRUCTIONS,
          id: current.instructionsId,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          id: current.instructionsId,
          "data-part": "instructions",
          style: INSTRUCTIONS_STYLE,
        }),
      },
      announcer: {
        tag: "div",
        selects: (current) => [current.announcementToken],
        state: (current) => ({
          message: current.announcement,
          token: current.announcementToken,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "announcer",
          "aria-live": "polite",
          "aria-atomic": "true",
          style: INSTRUCTIONS_STYLE,
        }),
      },
      handle: {
        tag: "span",
        when: (_current, opts, address) => itemAt(opts, address.index) !== undefined,
        state: (_current, opts, address) => ({
          id: itemAt(opts, address.index),
          index: address.index ?? 0,
        }),
        attrs: (_current, opts, address): Record<string, AttrValue> => {
          const id = itemAt(opts, address.index);
          if (id === undefined) return {};
          return {
            "data-part": "handle",
            "data-handle-for": id,
            // The glyph is decorative; the row it belongs to carries the name.
            "aria-hidden": "true",
          };
        },
      },
      item: {
        tag: "div",
        role: "listitem",
        selects: (current, opts, address) => {
          const index = address.index ?? 0;
          const id = itemAt(opts, index);
          const transform = id === undefined ? undefined : transformFor(id, current, opts);
          return [
            id,
            current.phase,
            current.activeId,
            current.overId,
            current.focusedId,
            current.draggingIds,
            opts.selectedIds,
            opts.disabled === true,
            transform?.x,
            transform?.y,
          ];
        },
        when: (_current, opts, address) => itemAt(opts, address.index) !== undefined,
        state: (current, opts, address) => {
          const index = address.index ?? 0;
          const id = itemAt(opts, index);
          return {
            id,
            index,
            phase: current.phase,
            dragging: current.activeId === id,
            travelling: id !== undefined && current.draggingIds.includes(id),
            selected: id !== undefined && validSelection(opts.selectedIds, itemsOf(opts)).includes(id),
            over: current.overId === id,
            tabbable: opts.disabled !== true && id === rovingStop(itemsOf(opts), current.focusedId),
          };
        },
        attrs: (current, opts, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const id = itemAt(opts, index);
          if (id === undefined) return {};
          const transform = transformFor(id, current, opts);
          return {
            role: "listitem",
            "aria-roledescription": "sortable item",
            "aria-describedby": current.instructionsId,
            "data-id": id,
            "data-active": current.activeId === id ? "" : undefined,
            "data-dragging": current.draggingIds.includes(id) ? "" : undefined,
            "data-selected": validSelection(opts.selectedIds, itemsOf(opts)).includes(id) ? "" : undefined,
            "data-over": current.overId === id ? "" : undefined,
            tabindex: opts.disabled === true ? undefined : id === rovingStop(itemsOf(opts), current.focusedId) ? 0 : -1,
            style: (() => {
              if (transform === undefined) return undefined;
              const base = `transform: translate3d(${String(transform.x)}px, ${String(transform.y)}px, 0);`;
              if (opts.reducedMotion === true) return base;
              if (current.phase === "settling" && current.draggingIds.includes(id)) {
                const duration = opts.settleDurationMs ?? 0;
                return duration > 0 ? base + ` transition: transform ${String(duration)}ms ease;` : base;
              }
              if (
                current.activeId !== id &&
                !current.draggingIds.includes(id) &&
                (current.phase === "dragging" || current.phase === "settling") &&
                opts.animateGaps !== false
              ) {
                const duration = opts.gapDurationMs ?? 0;
                return duration > 0 ? base + ` transition: transform ${String(duration)}ms ease-out;` : base;
              }
              return base;
            })(),
          };
        },
      },
    };
  },
  agent: {
    actions: ["order", "cancel", "focusIn", "keyDown"],
    contract: ({ api }) => ({
      state: () => JSON.stringify(api.order()),
      restore: () => false,
    }),
  },
});
