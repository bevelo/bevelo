// A strict multi-container sortable. The primitive receives
// measured container/item geometry and normalized input as plain facts; the
// adapter owns elements, pointer capture, measurement and DOM effects.
//
// The drag is @bevelo/dnd's reducer, as in the strict single-list sortable:
// each measured container is a zone, and the reducer finds the container and
// gap under the dragged row. What changes here is projection: the gap is
// anchored to a row id and resolved against the whole board, so the committed
// value is the item order of every container.
//
// @stable

import { boardZones, carrySelection, dragReducer, idle, noModifiers } from "@bevelo/dnd/state";
import type { DragLayout, DragState } from "@bevelo/dnd/state";
import type { Point, Rect, Size } from "@bevelo/runtime/geometry";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { projectBoardLayout } from "./sortable-board-layout";
import { axisOfRows, measuredZone, modifiedDelta, pressAnswer, rowKeys } from "./sortable-drag-logic";
import type { DragPress } from "./sortable-drag-logic";
import type { PrimitiveSortableModifier } from "./sortable-strict";
import { bindSortableBoard } from "../bindings/sortable-board";

export interface PrimitiveSortableBoardContainerInput {
  readonly id: string;
  readonly items: readonly string[];
}

export interface PrimitiveSortableBoardMeasurement {
  readonly id: string;
  readonly rect: Rect;
  /** The container's content box, where a row dropped into it lands while it is empty. */
  readonly content?: Rect;
  readonly items: readonly { readonly id: string; readonly rect: Rect }[];
}

export interface PrimitiveSortableBoardAnnouncementDetail {
  readonly activeId: string;
  readonly activeContainerId?: string;
  readonly overContainerId?: string;
  /** 1-based prospective position inside the target container. */
  readonly position: number;
  /** Item count in the prospective target container. */
  readonly count: number;
  readonly containers: readonly PrimitiveSortableBoardContainerInput[];
}

export type PrimitiveSortableBoardAnnouncement = (
  detail: PrimitiveSortableBoardAnnouncementDetail,
) => string | undefined;

export interface PrimitiveSortableBoardAnnouncements {
  readonly lift?: PrimitiveSortableBoardAnnouncement;
  readonly move?: PrimitiveSortableBoardAnnouncement;
  readonly drop?: PrimitiveSortableBoardAnnouncement;
  readonly cancel?: PrimitiveSortableBoardAnnouncement;
}

export type PrimitiveSortableBoardOptions = {
  /** The board the host controls. Present, the host owns the order and must apply `onBoardChange`. */
  containers?: readonly PrimitiveSortableBoardContainerInput[];
  /** The starting board when the host does not control it; drops then commit locally. */
  defaultContainers?: readonly PrimitiveSortableBoardContainerInput[];
  /** Called once when a drag settles on a different board order. */
  onBoardChange?: (containers: readonly PrimitiveSortableBoardContainerInput[]) => void;
  /** Enables selection-aware dragging. The host owns selection; the primitive freezes cargo when a press starts. */
  multiSelect?: boolean;
  /** The host's selected row ids, read as plain facts in flattened board order. */
  selectedIds?: readonly string[];
  /** Called when a press on an unselected row collapses the selection to that row. */
  onSelectionChange?: (ids: string[]) => void;
  /** Screen-reader copy for lift/move/drop/cancel. The adapter owns the live region. */
  announcements?: PrimitiveSortableBoardAnnouncements;
  /** Pure drag-position constraints, applied before board projection. */
  modifiers?: readonly PrimitiveSortableModifier[];
  /** Whether displaced rows animate between slots. */
  animateGaps?: boolean;
  /** Duration of displaced-row gap motion. */
  gapDurationMs?: number;
  /** CSS easing for displaced-row gap motion; a `var()` lets one long curve live on the root. */
  gapEasing?: string;
  /** Adapter-supplied reduced-motion fact; true makes gap/glide motion instant. */
  reducedMotion?: boolean;
  /** Edge scrolling while a pointer drag is active; the root binding performs it. */
  autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number };
  /** Motion for the drag copy, such as `createDragMotion()` from `@bevelo/motion`; the root binding performs it. */
  motion?: unknown;
  /** Scrolls a keyboard-moved row's slot into view when the rows around it are not rendered. */
  onRevealItem?: (target: { readonly containerId: string; readonly index: number; readonly id: string }) => void;
  activationDistance?: number;
  /** How long the adapter waits before settling a drop; the primitive owns no timer. */
  settleDurationMs?: number;
  /** Hold time that can activate a drag; the adapter supplies the held-point tick. */
  activationDelayMs?: number;
  /** Pointer drift tolerated while waiting for that hold time. */
  activationDelayTolerance?: number;
  /** When true, only a press the adapter marks as landing on the row's handle may start a pointer drag. */
  handleOnly?: boolean;
  /**
   * When true (the default) the adapter shows a copy of the active row above the
   * page and the row itself stays in its slot, transparent, so a row crossing into
   * another scrolling container is never clipped. False translates the row itself.
   */
  dragOverlay?: boolean;
  disabled?: boolean;
  label?: string;
  id?: string;
  idSeed?: string;
  keyboardInstructions?: string;
};

export type PrimitiveSortableBoardState = {
  phase: "idle" | "pending" | "dragging" | "settling";
  activeId: string | undefined;
  /** The rows travelling with the active row, frozen when the press started. Empty while idle. */
  draggingIds: readonly string[];
  activeContainerId: string | undefined;
  overContainerId: string | undefined;
  /** Insertion slot in the target container, measured before any same-container removal adjustment. */
  overIndex: number | undefined;
  focusedId: string | undefined;
  delta: Point;
  /** Scroll the layout took underneath a pointer drag; rendering adds it to delta. */
  compensation: Point;
  /** The active row's rect at lift; its size stands in for rows a virtual list has not rendered. */
  activeRect: Rect | undefined;
  input: "pointer" | "keyboard" | undefined;
  /** The prospective board while dragging/settling; the committed board while idle. */
  containers: readonly PrimitiveSortableBoardContainerInput[];
  /** The board an uncontrolled host last committed; unused while `containers` is controlled. */
  uncontrolled: readonly PrimitiveSortableBoardContainerInput[];
  layout: readonly PrimitiveSortableBoardMeasurement[];
  instructionsId: string;
  announcement: string | undefined;
  /** Bumped even when the same sentence repeats, so the adapter can rewrite the live region. */
  announcementToken: number;
};

export interface PrimitiveSortableBoardPointerInput {
  readonly id?: string;
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly atTime: number;
  readonly button?: number;
  readonly isPrimary?: boolean;
  /** Whether the adapter found the press target inside this row's drag handle. */
  readonly handle?: boolean;
  readonly pointerType?: string;
}

export interface PrimitiveSortableBoardKeyInput {
  readonly key: string;
  readonly id?: string;
  readonly shiftKey?: boolean;
  readonly atTime: number;
  /** Whether the row reads right to left, which flips Left and Right between containers. */
  readonly rtl?: boolean;
}

export interface PrimitiveSortableBoardEffects {
  readonly preventDefault: boolean;
  readonly capturePointer: boolean;
  readonly releasePointer: boolean;
  readonly focusItem?: string;
  /** Ask the adapter to call `settle()` after this many milliseconds. */
  readonly settleAfterMs?: number;
}

export interface PrimitiveSortableBoardApi {
  /** Replaces the adapter-measured container and row geometry. */
  setLayout(containers: readonly PrimitiveSortableBoardMeasurement[]): void;
  /** Replaces the adapter-measured viewport used by viewport-aware modifiers. */
  setViewport(size: Size): void;
  pointerDown(input: PrimitiveSortableBoardPointerInput): PrimitiveSortableBoardEffects;
  pointerMove(input: PrimitiveSortableBoardPointerInput): PrimitiveSortableBoardEffects;
  pointerUp(input: PrimitiveSortableBoardPointerInput): PrimitiveSortableBoardEffects;
  pointerCancel(input: PrimitiveSortableBoardPointerInput): PrimitiveSortableBoardEffects;
  keyDown(input: PrimitiveSortableBoardKeyInput): PrimitiveSortableBoardEffects;
  /** Settles a dropped drag after the adapter's timer or motion ends. */
  settle(): void;
  /** A row received DOM focus; the roving tab stop follows it. */
  focusIn(input: { readonly id?: string }): void;
  /** The prospective board while dragging, or the committed board while idle. */
  containers(): readonly PrimitiveSortableBoardContainerInput[];
  /** The committed board: the controlled prop, or the uncontrolled copy. */
  value(): readonly PrimitiveSortableBoardContainerInput[];
  cancel(): void;
}

const ORIGIN: Point = { x: 0, y: 0 };
const DEFAULT_KEYBOARD_INSTRUCTIONS =
  "Press Space or Enter to lift an item, use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.";
const INSTRUCTIONS_STYLE =
  "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap";

const NO_EFFECTS: PrimitiveSortableBoardEffects = {
  preventDefault: false,
  capturePointer: false,
  releasePointer: false,
};

function boardOf(
  options: PrimitiveSortableBoardOptions,
  state: Pick<PrimitiveSortableBoardState, "uncontrolled">,
): readonly PrimitiveSortableBoardContainerInput[] {
  return Array.isArray(options.containers) ? options.containers : state.uncontrolled;
}

function initialBoard(options: PrimitiveSortableBoardOptions): readonly PrimitiveSortableBoardContainerInput[] {
  if (Array.isArray(options.containers)) return options.containers;
  return Array.isArray(options.defaultContainers) ? options.defaultContainers : [];
}

function flatIds(containers: readonly PrimitiveSortableBoardContainerInput[]): readonly string[] {
  return containers.flatMap((container) => container.items);
}

function validSelection(
  selectedIds: readonly string[] | undefined,
  ids: readonly string[],
): readonly string[] {
  if (!Array.isArray(selectedIds)) return [];
  return ids.filter((id) => selectedIds.includes(id));
}

function travellingFor(
  options: PrimitiveSortableBoardOptions,
  board: readonly PrimitiveSortableBoardContainerInput[],
  activeId: string,
): readonly string[] {
  const ids = flatIds(board);
  if (options.multiSelect !== true) return [activeId];
  const selected = validSelection(options.selectedIds, ids);
  if (!selected.includes(activeId)) return [activeId];
  return ids.filter((id) => selected.includes(id));
}

function instructionsIdOf(options: PrimitiveSortableBoardOptions): string {
  const host = options.id ?? "";
  if (host !== "") return host + "-instructions";
  return generateId("strict-board-instructions", options.idSeed);
}

function locate(
  containers: readonly PrimitiveSortableBoardContainerInput[],
  id: string | undefined,
): { readonly containerId: string; readonly containerIndex: number; readonly index: number } | undefined {
  if (id === undefined) return undefined;
  for (let containerIndex = 0; containerIndex < containers.length; containerIndex += 1) {
    const container = containers[containerIndex];
    if (container === undefined) continue;
    const index = container.items.indexOf(id);
    if (index !== -1) return { containerId: container.id, containerIndex, index };
  }
  return undefined;
}

function sameBoard(
  first: readonly PrimitiveSortableBoardContainerInput[],
  second: readonly PrimitiveSortableBoardContainerInput[],
): boolean {
  if (first.length !== second.length) return false;
  return first.every((container, index) => {
    const other = second[index];
    return other !== undefined && container.id === other.id &&
      container.items.length === other.items.length &&
      container.items.every((id, itemIndex) => id === other.items[itemIndex]);
  });
}

function sameMeasurements(
  first: readonly PrimitiveSortableBoardMeasurement[],
  second: readonly PrimitiveSortableBoardMeasurement[],
): boolean {
  if (first.length !== second.length) return false;
  return first.every((container, index) => {
    const other = second[index];
    if (other === undefined || container.id !== other.id) return false;
    if (
      container.content?.x !== other.content?.x ||
      container.content?.y !== other.content?.y ||
      container.rect.x !== other.rect.x ||
      container.rect.y !== other.rect.y ||
      container.rect.width !== other.rect.width ||
      container.rect.height !== other.rect.height ||
      container.items.length !== other.items.length
    ) return false;
    return container.items.every((item, itemIndex) => {
      const otherItem = other.items[itemIndex];
      return otherItem !== undefined && item.id === otherItem.id &&
        item.rect.x === otherItem.rect.x &&
        item.rect.y === otherItem.rect.y &&
        item.rect.width === otherItem.rect.width &&
        item.rect.height === otherItem.rect.height;
    });
  });
}

function itemAt(
  board: readonly PrimitiveSortableBoardContainerInput[],
  containerScope: string | undefined,
  index: number | undefined,
): string | undefined {
  const container = board.find((candidate) => candidate.id === containerScope);
  return container?.items[index ?? 0];
}

function measuredItem(
  layout: readonly PrimitiveSortableBoardMeasurement[],
  id: string | undefined,
): { readonly container: PrimitiveSortableBoardMeasurement; readonly item: { readonly id: string; readonly rect: Rect }; readonly index: number } | undefined {
  if (id === undefined) return undefined;
  for (const container of layout) {
    for (let index = 0; index < container.items.length; index += 1) {
      const item = container.items[index];
      if (item?.id === id) return { container, item, index };
    }
  }
  return undefined;
}

/** Scroll the layout took under the active row since lift. A row a virtual
 * list has unmounted has no fresh rect, so the last known value stands. */
function compensationFor(
  activeId: string | undefined,
  activationRect: Rect | undefined,
  layout: readonly PrimitiveSortableBoardMeasurement[],
  previous: Point,
): Point {
  if (activeId === undefined || activationRect === undefined) return ORIGIN;
  const fresh = measuredItem(layout, activeId)?.item.rect;
  if (fresh === undefined) return previous;
  return { x: activationRect.x - fresh.x, y: activationRect.y - fresh.y };
}


function containerAxis(container: PrimitiveSortableBoardMeasurement): "vertical" | "horizontal" {
  return axisOfRows(container.items, container.rect);
}

function axisPoint(x: number, y: number, axis: "vertical" | "horizontal"): Point {
  return axis === "vertical" ? { x: 0, y } : { x, y: 0 };
}

function slotDelta(
  from: Rect,
  to: Rect,
  axis: "vertical" | "horizontal",
): Point {
  return axis === "vertical" ? { x: 0, y: to.y - from.y } : { x: to.x - from.x, y: 0 };
}

type Axis = "vertical" | "horizontal";

/** What every row's displacement shares for one state; computed once per state. */
interface DragFacts {
  readonly board: readonly PrimitiveSortableBoardContainerInput[];
  readonly projection: ReturnType<typeof projectBoardLayout>;
  readonly from: { readonly containerId: string; readonly index: number };
  readonly to: { readonly containerId: string; readonly index: number };
  readonly size: Size;
  readonly containers: ReadonlyMap<string, {
    readonly axis: Axis;
    readonly rects: ReadonlyMap<string, Rect>;
    readonly gap: number;
  }>;
}

const dragFactsCache = new WeakMap<PrimitiveSortableBoardState, DragFacts | null>();

/** The space between two consecutive measured rows, or 0 with fewer than two. */
function gapOf(container: PrimitiveSortableBoardMeasurement, axis: Axis): number {
  const first = container.items[0]?.rect;
  const second = container.items[1]?.rect;
  if (first === undefined || second === undefined) return 0;
  const gap = axis === "vertical" ? second.y - (first.y + first.height) : second.x - (first.x + first.width);
  return gap > 0 ? gap : 0;
}

function dragFactsFor(state: PrimitiveSortableBoardState, options: PrimitiveSortableBoardOptions): DragFacts | undefined {
  const board = boardOf(options, state);
  const cached = dragFactsCache.get(state);
  if (cached !== undefined && (cached === null || cached.board === board)) return cached ?? undefined;
  const from = locate(board, state.activeId);
  const to = locate(state.containers, state.activeId);
  const activeRect = state.activeRect ?? measuredItem(state.layout, state.activeId)?.item.rect;
  if (from === undefined || to === undefined || activeRect === undefined) {
    dragFactsCache.set(state, null);
    return undefined;
  }
  const containers = new Map<string, { axis: Axis; rects: Map<string, Rect>; gap: number }>();
  for (const container of state.layout) {
    const axis = containerAxis(container);
    containers.set(container.id, {
      axis,
      rects: new Map(container.items.map((item) => [item.id, item.rect])),
      gap: gapOf(container, axis),
    });
  }
  const facts: DragFacts = {
    board,
    projection: projectBoardLayout(board, state.containers, state.layout),
    from: { containerId: from.containerId, index: from.index },
    to: { containerId: to.containerId, index: to.index },
    size: { width: activeRect.width, height: activeRect.height },
    containers,
  };
  dragFactsCache.set(state, facts);
  return facts;
}

function measuredExtent(
  id: string,
  state: PrimitiveSortableBoardState,
  gap: number,
  axis: Axis,
): number {
  const rect = measuredItem(state.layout, id)?.item.rect ?? state.activeRect;
  if (rect === undefined) return 0;
  return (axis === "vertical" ? rect.height : rect.width) + gap;
}

/**
 * The displacement of a non-active row for a multi-row move.
 *
 * A row moves by the space the whole travelling block adds before it, minus the
 * space the block vacated before it. Counting only the primary is visibly wrong
 * when cargo is removed from the target container: a row can need to close the
 * cargo's old slot while opening no new slot for the primary at all.
 */
function multiDisplacementFor(
  _id: string,
  containerScope: string,
  index: number,
  state: PrimitiveSortableBoardState,
  facts: DragFacts,
): Point | undefined {
  const measured = facts.containers.get(containerScope);
  if (measured === undefined || state.overIndex === undefined) return undefined;
  const cargo = new Set(state.draggingIds);
  const items = facts.board.find((container) => container.id === containerScope)?.items ?? [];
  const axis = measured.axis;

  let vacated = 0;
  for (let position = 0; position < index; position += 1) {
    const before = items[position];
    if (before !== undefined && cargo.has(before)) {
      vacated += measuredExtent(before, state, measured.gap, axis);
    }
  }

  let opened = 0;
  if (containerScope === facts.to.containerId) {
    const nonTravellingBefore = items.slice(0, index).filter((item) => !cargo.has(item)).length;
    if (nonTravellingBefore >= state.overIndex) {
      const target = facts.containers.get(facts.to.containerId);
      const targetGap = target?.gap ?? measured.gap;
      for (const travellingId of state.draggingIds) {
        opened += measuredExtent(travellingId, state, targetGap, axis);
      }
    }
  }

  const amount = opened - vacated;
  return axis === "vertical" ? { x: 0, y: amount } : { x: amount, y: 0 };
}

/**
 * The displacement of a non-active row for the current prospective move.
 *
 * Rows closing a gap move to the slot of the sibling next to them, so rows of
 * different sizes stay flush. A sibling a virtual list has not rendered has no
 * slot to aim at, and neither does a gap opening in another container, so
 * those use the active row's size plus the container's gap along its axis.
 * Indices are positions in the committed board, never in the rendered window.
 */
function displacementFor(
  id: string,
  containerScope: string | undefined,
  index: number,
  state: PrimitiveSortableBoardState,
  options: PrimitiveSortableBoardOptions,
): Point | undefined {
  if ((state.phase !== "dragging" && state.phase !== "settling") || state.activeId === undefined) return undefined;
  if (id === state.activeId || containerScope === undefined) return undefined;
  const facts = dragFactsFor(state, options);
  const measured = facts?.containers.get(containerScope);
  if (facts === undefined || measured === undefined) return undefined;
  const projected = facts.projection.rects.get(id);
  const original = measured.rects.get(id);
  if (projected !== undefined && original !== undefined) {
    return { x: projected.x - original.x, y: projected.y - original.y };
  }
  if (state.draggingIds.length > 1) return multiDisplacementFor(id, containerScope, index, state, facts);
  const { from, to } = facts;
  const pitch = axisPoint(facts.size.width + measured.gap, facts.size.height + measured.gap, measured.axis);
  const items = facts.board.find((container) => container.id === containerScope)?.items ?? [];
  const toward = (neighbour: string | undefined, sign: 1 | -1): Point => {
    const current = measured.rects.get(id);
    const target = neighbour === undefined ? undefined : measured.rects.get(neighbour);
    if (current !== undefined && target !== undefined) return slotDelta(current, target, measured.axis);
    return { x: sign * pitch.x, y: sign * pitch.y };
  };

  if (from.containerId === to.containerId && containerScope === from.containerId) {
    if (from.index < to.index && index > from.index && index <= to.index) return toward(items[index - 1], -1);
    if (from.index > to.index && index < from.index && index >= to.index) return toward(items[index + 1], 1);
    return ORIGIN;
  }
  if (containerScope === from.containerId && index > from.index) return toward(items[index - 1], -1);
  if (containerScope === to.containerId && state.overIndex !== undefined && index >= state.overIndex) return pitch;
  return ORIGIN;
}

function transformFor(
  id: string,
  containerScope: string | undefined,
  index: number,
  state: PrimitiveSortableBoardState,
  options: PrimitiveSortableBoardOptions,
): Point | undefined {
  if ((state.phase !== "dragging" && state.phase !== "settling") || state.activeId === undefined) return undefined;
  if (id === state.activeId || state.draggingIds.includes(id)) {
    return {
      x: state.delta.x + state.compensation.x,
      y: state.delta.y + state.compensation.y,
    };
  }
  return displacementFor(id, containerScope, index, state, options);
}

function acrossStep(key: string, rtl: boolean | undefined): number {
  if (key === "ArrowRight") return rtl === true ? -1 : 1;
  if (key === "ArrowLeft") return rtl === true ? 1 : -1;
  return 0;
}

function focusTarget(
  containers: readonly PrimitiveSortableBoardContainerInput[],
  focusedId: string | undefined,
  key: string,
  rtl: boolean | undefined,
): string | undefined {
  const at = locate(containers, focusedId) ?? locate(containers, containers[0]?.items[0]);
  if (at === undefined) return containers[0]?.items[0];
  const container = containers[at.containerIndex];
  if (container === undefined) return undefined;
  if (key === "ArrowDown") return container.items[Math.min(container.items.length - 1, at.index + 1)];
  if (key === "ArrowUp") return container.items[Math.max(0, at.index - 1)];
  if (key === "Home") return container.items[0];
  if (key === "End") return container.items[container.items.length - 1];
  const direction = acrossStep(key, rtl);
  if (direction === 0) return undefined;
  for (let next = at.containerIndex + direction; next >= 0 && next < containers.length; next += direction) {
    const candidate = containers[next];
    if (candidate !== undefined && candidate.items.length > 0) {
      return candidate.items[Math.min(candidate.items.length - 1, at.index)];
    }
  }
  return undefined;
}

function positionDetail(
  containers: readonly PrimitiveSortableBoardContainerInput[],
  activeId: string | undefined,
): { readonly containerId: string | undefined; readonly position: number; readonly count: number } {
  const at = locate(containers, activeId);
  if (at === undefined) return { containerId: undefined, position: 0, count: 0 };
  const container = containers.find((candidate) => candidate.id === at.containerId);
  return { containerId: at.containerId, position: at.index + 1, count: container?.items.length ?? 0 };
}

function defaultAnnouncement(
  kind: keyof PrimitiveSortableBoardAnnouncements,
  detail: PrimitiveSortableBoardAnnouncementDetail,
): string {
  const container = detail.overContainerId ?? detail.activeContainerId ?? "board";
  if (kind === "lift") return `${detail.activeId} lifted from ${detail.activeContainerId ?? "its container"}.`;
  if (kind === "move") return `${detail.activeId} moved to ${container}, position ${detail.position} of ${detail.count}.`;
  if (kind === "drop") return `${detail.activeId} dropped in ${container}, position ${detail.position} of ${detail.count}.`;
  return `Dragging cancelled. ${detail.activeId} returned to its original position.`;
}

function announcementFor(
  options: PrimitiveSortableBoardOptions,
  kind: keyof PrimitiveSortableBoardAnnouncements,
  activeId: string | undefined,
  fromContainerId: string | undefined,
  containers: readonly PrimitiveSortableBoardContainerInput[],
): string | undefined {
  if (activeId === undefined) return undefined;
  const position = positionDetail(containers, activeId);
  const detail: PrimitiveSortableBoardAnnouncementDetail = {
    activeId,
    ...(fromContainerId === undefined ? {} : { activeContainerId: fromContainerId }),
    ...(position.containerId === undefined ? {} : { overContainerId: position.containerId }),
    position: position.position,
    count: position.count,
    containers,
  };
  const custom = options.announcements?.[kind];
  if (custom !== undefined) return custom(detail);
  return defaultAnnouncement(kind, detail);
}

function effects(
  preventDefault: boolean,
  capturePointer: boolean,
  releasePointer: boolean,
  focusItem?: string,
): PrimitiveSortableBoardEffects {
  return {
    preventDefault,
    capturePointer,
    releasePointer,
    ...(focusItem === undefined ? {} : { focusItem }),
  };
}

export const sortableBoardStrictPrimitive = definePrimitive<
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
  PrimitiveSortableBoardApi
>({
  name: "sortable-board-strict",
  defaults: {
    multiSelect: false,
    selectedIds: [],
    activationDistance: 4,
    settleDurationMs: 0,
    activationDelayMs: 0,
    handleOnly: false,
    dragOverlay: true,
    animateGaps: true,
    gapDurationMs: 120,
    gapEasing: "ease-out",
    disabled: false,
    label: "",
    id: "",
    keyboardInstructions: DEFAULT_KEYBOARD_INSTRUCTIONS,
  },
  options: {
    containers: "list",
    defaultContainers: "list",
    onBoardChange: "callback",
    multiSelect: "boolean",
    selectedIds: "list",
    onSelectionChange: "callback",
    announcements: "value",
    modifiers: "list",
    activationDistance: "number",
    settleDurationMs: "number",
    activationDelayMs: "number",
    activationDelayTolerance: "number",
    handleOnly: "boolean",
    dragOverlay: "boolean",
    animateGaps: "boolean",
    gapDurationMs: "number",
    gapEasing: "string",
    reducedMotion: "boolean",
    autoScroll: "value",
    motion: "value",
    onRevealItem: "callback",
    disabled: "boolean",
    label: "string",
    id: "id",
    idSeed: "string",
    keyboardInstructions: "string",
  },
  state: (options) => {
    const board = initialBoard(options);
    return {
      phase: "idle",
      activeId: undefined,
      draggingIds: [],
      activeContainerId: undefined,
      overContainerId: undefined,
      overIndex: undefined,
      focusedId: board[0]?.items[0],
      delta: ORIGIN,
      compensation: ORIGIN,
      activeRect: undefined,
      input: undefined,
      containers: board,
      uncontrolled: board,
      layout: [],
      instructionsId: instructionsIdOf(options),
      announcement: undefined,
      announcementToken: 0,
    };
  },
  sync: (options, state) => {
    const committed = boardOf(options, state);
    const ids = flatIds(committed);
    return {
      focusedId:
        state.focusedId !== undefined && ids.includes(state.focusedId) ? state.focusedId : ids[0],
      ...(state.phase === "idle" ? { containers: committed } : {}),
    };
  },
  api: ({ get, set, options, emit }) => {
    /** The active row's activation-time slot. Fresh measurements move under a
     * scroll; this pinned rect is what the pointer delta is measured against. */
    let activationRect: Rect | undefined;
    /** The channel whose normalized input is driving the current gesture. */
    let lastChannel: "pointer" | "keyboard" | undefined;
    /** The selection frozen for the current press, in flattened board order. */
    let travelling: readonly string[] = [];
    /** Plain viewport facts supplied by the adapter; Infinity makes viewport
     * modifiers inert until a client measurement exists (SSR included). */
    let viewport: Size = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
    /** A pointer press waiting for its activation distance or hold. */
    let press: DragPress | undefined;
    /** Where the pointer driving the drag went down; deltas count from here. */
    let pressOrigin: Point = ORIGIN;
    let pointerId: number | undefined;
    /** The drag as @bevelo/dnd's reducer holds it: the container and gap under the row. */
    let drag: DragState<"move"> = idle;
    /** The reducer pointer at lift. */
    let liftPointer: Point = ORIGIN;
    /** The constrained pointer travel of a pointer drag. */
    let pointerDelta: Point = ORIGIN;
    let version = 0;

    const reduce = dragReducer<"move">({ plugins: [boardZones(), { carry: carrySelection }] });
    const board = (): readonly PrimitiveSortableBoardContainerInput[] => boardOf(options(), get());

    const phaseNow = (): PrimitiveSortableBoardState["phase"] =>
      press !== undefined
        ? "pending"
        : drag.phase === "dragging"
          ? "dragging"
          : drag.phase === "dropping"
            ? "settling"
            : "idle";
    const activeNow = (): string | undefined => press?.id ?? (drag.phase === "idle" ? undefined : drag.source.primary);

    /**
     * One zone per measured container, its frame the container's box, its rows in
     * committed board order. A row a virtual list unmounted mid-drag keeps the slot
     * it lifted from, so the drag survives its own row scrolling away.
     */
    const layoutOf = (measurements: readonly PrimitiveSortableBoardMeasurement[]): DragLayout => {
      const active = activeNow();
      const home = active === undefined ? undefined : locate(board(), active)?.containerId;
      const missing = active !== undefined && activationRect !== undefined && measuredItem(measurements, active) === undefined;
      version += 1;
      return {
        zones: measurements.map((container) => {
          const rows = missing && container.id === home && active !== undefined && activationRect !== undefined
            ? [...container.items, { id: active, rect: activationRect }]
            : container.items;
          return measuredZone({
            id: container.id,
            axis: containerAxis(container) === "vertical" ? "y" : "x",
            rows,
            order: board().find((candidate) => candidate.id === container.id)?.items ?? [],
            frame: container.rect,
            version,
          });
        }),
      };
    };

    /**
     * The board the reducer's gap asks for. The gap is counted among the rendered
     * rows and then anchored to a row id, so a virtual list that renders a window
     * of a long column still inserts at the right place in the whole column.
     */
    const project = (): {
      readonly containers: readonly PrimitiveSortableBoardContainerInput[];
      readonly containerId: string;
      readonly index: number;
    } | undefined => {
      if (drag.phase !== "dragging" || drag.target?.kind !== "gap") return undefined;
      const target = drag.target;
      const zone = drag.layout.zones.find((candidate) => candidate.id === target.zoneId);
      if (zone === undefined || zone.kind !== "list") return undefined;
      const block = travelling.length === 0 ? [drag.source.primary] : travelling;
      const cargo = new Set(block);
      const rows = rowKeys(zone, new Set(drag.source.carried));
      const full = (board().find((container) => container.id === zone.id)?.items ?? []).filter((id) => !cargo.has(id));
      const before = rows[target.index];
      const after = rows[rows.length - 1];
      let index = 0;
      if (before !== undefined) {
        const at = full.indexOf(before);
        index = at < 0 ? full.length : at;
      } else if (after !== undefined) {
        const at = full.indexOf(after);
        index = at < 0 ? full.length : at + 1;
      }
      return { containers: moveBlockTo(board(), block, zone.id, index), containerId: zone.id, index };
    };

    const announce = (
      patch: Partial<PrimitiveSortableBoardState>,
      kind: keyof PrimitiveSortableBoardAnnouncements,
      activeId: string | undefined,
      fromContainerId: string | undefined,
      containers: readonly PrimitiveSortableBoardContainerInput[],
    ): void => {
      const message = announcementFor(options(), kind, activeId, fromContainerId, containers);
      if (message !== undefined && message !== "") {
        patch.announcement = message;
        patch.announcementToken = get().announcementToken + 1;
      }
    };

    const publish = (): void => {
      const previous = get();
      const was = previous.phase;
      const now = phaseNow();
      const activeId = activeNow();
      const activeContainerId = activeId === undefined
        ? undefined
        : previous.activeContainerId ?? locate(board(), activeId)?.containerId;
      // A keyboard drag moves by slot, not by pixels, so its board and delta are
      // written by the key handler and survive here. Outside every container a
      // pointer keeps the last target, so the insertion line does not flicker.
      const projected = activeId !== undefined && now === "dragging" && lastChannel === "pointer" ? project() : undefined;
      const containers = projected?.containers ?? (now === "idle" ? board() : previous.containers);
      const delta = now === "dragging"
        ? (lastChannel === "keyboard" ? (was === "dragging" ? previous.delta : ORIGIN) : pointerDelta)
        : now === "settling" ? previous.delta : ORIGIN;
      const patch: Partial<PrimitiveSortableBoardState> = {
        phase: now,
        activeId,
        draggingIds: now === "idle" ? [] : travelling,
        activeContainerId,
        overContainerId: projected?.containerId ?? (now === "idle" ? undefined : previous.overContainerId),
        overIndex: projected?.index ?? (now === "idle" ? undefined : previous.overIndex),
        delta,
        compensation: compensationFor(activeId, activationRect, previous.layout, previous.compensation),
        activeRect: now === "idle" ? undefined : activationRect,
        input: now === "idle" ? undefined : lastChannel,
        containers,
      };

      const before = positionDetail(previous.containers, activeId ?? previous.activeId);
      const after = positionDetail(containers, activeId ?? previous.activeId);
      let kind: keyof PrimitiveSortableBoardAnnouncements | undefined;
      if (was !== "dragging" && now === "dragging") kind = "lift";
      else if (
        was === "dragging" && now === "dragging" &&
        (before.containerId !== after.containerId || before.position !== after.position)
      ) kind = "move";
      else if (was === "dragging" && now === "settling") kind = "drop";
      else if (was === "dragging" && now === "idle") kind = "cancel";

      if (now === "settling" && activeId !== undefined) {
        const landing = landingDeltaFor(activeId, containers, board(), previous.layout, activationRect);
        if (landing !== undefined) patch.delta = landing;
      }

      if (kind !== undefined) {
        const announcedId = kind === "cancel" && activeId === undefined ? previous.activeId : activeId;
        announce(patch, kind, announcedId, activeContainerId ?? previous.activeContainerId, containers);
      }
      set(patch);
    };

    /** Lifts the frozen cargo with the reducer; false when the row is in no measured slot. */
    const lift = (id: string, input: "pointer" | "keyboard", pointer: Point): boolean => {
      const next = reduce(idle, {
        type: "start",
        ids: travelling.length === 0 ? [id] : travelling,
        primary: id,
        input,
        pointer,
        layout: layoutOf(get().layout),
        modifiers: noModifiers,
      });
      if (next.phase !== "dragging") return false;
      drag = next;
      liftPointer = pointer;
      pointerDelta = ORIGIN;
      return true;
    };

    const movePointer = (point: Point): void => {
      const raw = { x: point.x - pressOrigin.x, y: point.y - pressOrigin.y };
      const base = activationRect ?? { x: 0, y: 0, width: 0, height: 0 };
      pointerDelta = modifiedDelta(options().modifiers ?? [], base, raw, viewport);
      drag = reduce(drag, { type: "move", pointer: { x: liftPointer.x + pointerDelta.x, y: liftPointer.y + pointerDelta.y } });
    };

    const resetDragFacts = (): void => {
      press = undefined;
      pointerId = undefined;
      activationRect = undefined;
      travelling = [];
      lastChannel = undefined;
      pointerDelta = ORIGIN;
    };

    const idlePatch = (containers: readonly PrimitiveSortableBoardContainerInput[]): Partial<PrimitiveSortableBoardState> => ({
      phase: "idle",
      containers,
      delta: ORIGIN,
      compensation: ORIGIN,
      activeRect: undefined,
      input: undefined,
      activeId: undefined,
      draggingIds: [],
      activeContainerId: undefined,
      overContainerId: undefined,
      overIndex: undefined,
    });

    const completeDrop = (): void => {
      if (drag.phase !== "dropping") return;
      const next = get().containers.map((container) => ({ id: container.id, items: [...container.items] }));
      const current = board();
      const controlled = Array.isArray(options().containers);
      drag = reduce(drag, { type: "settled" });
      resetDragFacts();
      set({
        ...idlePatch(controlled ? current : next),
        ...(controlled ? {} : { uncontrolled: next }),
      });
      if (!sameBoard(next, current)) {
        emit("onBoardChange", next);
      }
    };

    /** Ends a drop now for a zero duration, or asks the adapter for the wait. */
    const settleEffect = (): Pick<PrimitiveSortableBoardEffects, "settleAfterMs"> => {
      if (drag.phase !== "dropping") return {};
      const duration = options().settleDurationMs ?? 0;
      if (!(duration > 0)) {
        completeDrop();
        return {};
      }
      return { settleAfterMs: duration };
    };

    const cancelDrag = (): void => {
      press = undefined;
      if (drag.phase === "dragging") drag = reduce(drag, { type: "cancel" });
      if (drag.phase === "dropping") drag = reduce(drag, { type: "settled" });
      publish();
      resetDragFacts();
      set(idlePatch(board()));
    };

    /** Moves a keyboard-held row one slot, to an end, or to the neighbouring container. */
    const keyboardMove = (key: string, rtl: boolean | undefined): boolean => {
      const state = get();
      const activeId = state.activeId;
      const at = locate(state.containers, activeId);
      if (activeId === undefined || at === undefined) return false;
      const container = state.containers[at.containerIndex];
      if (container === undefined) return false;
      const cargo = new Set(travelling.length === 0 ? [activeId] : travelling);
      const withoutCargo = (items: readonly string[]): readonly string[] => items.filter((id) => !cargo.has(id));
      // The insertion index is counted among rows that are not travelling. It
      // is anchored at the primary rather than the first cargo row, because the
      // primary is the collision participant: ArrowUp moves it before its previous
      // non-cargo row and the frozen block follows that decision.
      const anchor = container.items.slice(0, at.index).filter((id) => !cargo.has(id)).length;
      const sourceLength = withoutCargo(container.items).length;
      let target: { readonly containerId: string; readonly index: number } | undefined;
      if (key === "ArrowUp" || key === "ArrowDown") {
        const index = Math.min(sourceLength, Math.max(0, anchor + (key === "ArrowUp" ? -1 : 1)));
        target = { containerId: container.id, index };
      } else if (key === "Home" || key === "End") {
        target = { containerId: container.id, index: key === "Home" ? 0 : sourceLength };
      } else {
        const direction = acrossStep(key, rtl);
        const next = state.containers[at.containerIndex + direction];
        if (direction !== 0 && next !== undefined) {
          target = { containerId: next.id, index: Math.min(anchor, withoutCargo(next.items).length) };
        }
      }
      if (target === undefined) return false;
      if (target.containerId === at.containerId && target.index === anchor) return true;
      const containers = moveBlockTo(state.containers, travelling.length === 0 ? [activeId] : travelling, target.containerId, target.index);
      const patch: Partial<PrimitiveSortableBoardState> = {
        containers,
        overContainerId: target.containerId,
        overIndex: target.index,
        delta: landingDeltaFor(activeId, containers, board(), state.layout, activationRect) ?? state.delta,
      };
      announce(patch, "move", activeId, state.activeContainerId, containers);
      set(patch);
      return true;
    };

    const prepareTravelling = (id: string): void => {
      const currentBoard = board();
      if (!flatIds(currentBoard).includes(id)) return;
      const measured = new Set(get().layout.flatMap((container) => container.items.map((item) => item.id)));
      travelling = travellingFor(options(), currentBoard, id).filter((travellingId) => measured.has(travellingId));
      if (
        options().multiSelect === true &&
        !validSelection(options().selectedIds, flatIds(currentBoard)).includes(id)
      ) {
        emit("onSelectionChange", [id]);
      }
      set({ draggingIds: travelling });
    };

    return {
      setLayout(layout) {
        if (sameMeasurements(get().layout, layout)) return;
        const state = get();
        const keyboardDelta = state.input === "keyboard" && state.phase === "dragging" && state.activeId !== undefined
          ? landingDeltaFor(state.activeId, state.containers, board(), layout, activationRect)
          : undefined;
        set({
          layout,
          compensation: compensationFor(activeNow(), activationRect, layout, state.compensation),
          ...(keyboardDelta === undefined ? {} : { delta: keyboardDelta }),
        });
        // A scroll under a pointer that holds still moves content, not the
        // pointer, so the insertion target has to be found again.
        if (lastChannel === "pointer" && drag.phase === "dragging") {
          drag = reduce(drag, { type: "layout", layout: layoutOf(layout) });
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
          phaseNow() !== "idle" ||
          (input.button !== undefined && input.button !== 0) ||
          input.isPrimary === false ||
          (options().handleOnly === true && input.handle !== true)
        ) return NO_EFFECTS;
        const at = locate(board(), input.id);
        const rect = measuredItem(get().layout, input.id)?.item.rect;
        if (at === undefined || rect === undefined) return NO_EFFECTS;
        prepareTravelling(input.id);
        set({ focusedId: input.id, activeContainerId: at.containerId });
        lastChannel = "pointer";
        pointerId = input.pointerId;
        pressOrigin = { x: input.clientX, y: input.clientY };
        press = { id: input.id, pointerId: input.pointerId, origin: pressOrigin, at: input.atTime };
        activationRect = rect;
        publish();
        return effects(true, true, false, input.id);
      },
      pointerMove(input) {
        if (lastChannel !== "pointer" || input.pointerId !== pointerId) return NO_EFFECTS;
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
            resetDragFacts();
            publish();
            set({ activeContainerId: undefined, draggingIds: [] });
            return NO_EFFECTS;
          }
          // The lift is announced before the activating sample moves the row.
          publish();
        }
        if (drag.phase === "dragging") movePointer(point);
        publish();
        return effects(drag.phase === "dragging", false, false);
      },
      pointerUp(input) {
        if (lastChannel !== "pointer" || input.pointerId !== pointerId) return NO_EFFECTS;
        const hadPress = activeNow() !== undefined;
        if (press !== undefined) {
          resetDragFacts();
          publish();
          return effects(false, false, hadPress);
        }
        if (drag.phase === "dragging") drag = reduce(drag, { type: "drop" });
        pointerId = undefined;
        publish();
        return { ...effects(false, false, hadPress), ...settleEffect() };
      },
      pointerCancel(input) {
        if (lastChannel !== "pointer" || input.pointerId !== pointerId) return NO_EFFECTS;
        const hadPress = activeNow() !== undefined;
        cancelDrag();
        return effects(false, false, hadPress);
      },
      keyDown(input) {
        if (options().disabled === true) return NO_EFFECTS;
        const heldId = activeNow();
        const liftKey = input.key === " " || input.key === "Spacebar" || input.key === "Space" || input.key === "Enter";
        if (heldId !== undefined) {
          if (input.key === "Escape" || input.key === "Esc") {
            cancelDrag();
            return effects(true, false, false, heldId);
          }
          // Tab puts the row back and lets focus move on, so the keyboard is never trapped.
          if (input.key === "Tab") {
            cancelDrag();
            return NO_EFFECTS;
          }
          if (lastChannel !== "keyboard" || phaseNow() !== "dragging") return NO_EFFECTS;
          if (liftKey) {
            drag = reduce(drag, { type: "drop" });
            publish();
            return { ...effects(true, false, false, heldId), ...settleEffect() };
          }
          return keyboardMove(input.key, input.rtl) ? effects(true, false, false, heldId) : NO_EFFECTS;
        }

        if (phaseNow() === "settling") return NO_EFFECTS;
        if (!liftKey) {
          const next = focusTarget(board(), get().focusedId, input.key, input.rtl);
          if (next === undefined || next === get().focusedId) return NO_EFFECTS;
          set({ focusedId: next });
          return effects(true, false, false, next);
        }
        const rect = input.id === undefined ? undefined : measuredItem(get().layout, input.id)?.item.rect;
        if (input.id === undefined || locate(board(), input.id) === undefined || rect === undefined) return NO_EFFECTS;
        prepareTravelling(input.id);
        lastChannel = "keyboard";
        activationRect = rect;
        if (!lift(input.id, "keyboard", { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })) {
          resetDragFacts();
          set({ draggingIds: [] });
          return NO_EFFECTS;
        }
        publish();
        return effects(true, false, false, input.id);
      },
      settle() {
        completeDrop();
      },
      focusIn(input) {
        const id = input.id;
        if (id !== undefined && flatIds(board()).includes(id)) {
          set({ focusedId: id });
        }
      },
      containers() {
        return get().containers.map((container) => ({ id: container.id, items: [...container.items] }));
      },
      value() {
        return board().map((container) => ({ id: container.id, items: [...container.items] }));
      },
      cancel() {
        cancelDrag();
      },
    };
  },
  slots: (_state, options) => {
    const disabled = options.disabled === true;
    const instructions = options.keyboardInstructions ?? DEFAULT_KEYBOARD_INSTRUCTIONS;
    return {
      root: {
        tag: "div",
        role: "group",
        selects: (current, opts) => [
          current.phase,
          current.activeId,
          current.overContainerId,
          opts.disabled === true,
          opts.label,
        ],
        bind: (el, ctx) => bindSortableBoard(el, ctx),
        state: (current) => ({
          phase: current.phase,
          activeId: current.activeId,
          overContainerId: current.overContainerId,
          containers: current.containers,
          value: boardOf(options, current),
          disabled,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          role: "group",
          "data-sortable-board": "",
          "aria-label": options.label === undefined || options.label === "" ? undefined : options.label,
          "aria-describedby": current.instructionsId,
          "data-state": current.phase,
          "data-disabled": disabled ? "" : undefined,
        }),
      },
      instructions: {
        tag: "div",
        state: (current) => ({ text: instructions, id: current.instructionsId }),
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
      container: {
        tag: "div",
        role: "list",
        selects: (current, _opts, address) => [
          current.phase,
          current.overContainerId,
          current.containers.find((container) => container.id === address.scope)?.items,
        ],
        when: (current, opts, address) => boardOf(opts, current).some((container) => container.id === address.scope),
        state: (current, opts, address) => {
          const items = current.containers.find((container) => container.id === address.scope)?.items ?? [];
          const committed = boardOf(opts, current).find((container) => container.id === address.scope)?.items ?? [];
          return {
            id: address.scope,
            over: current.overContainerId === address.scope,
            items,
            empty: items.length === 0,
            committedEmpty: committed.length === 0,
          };
        },
        attrs: (current, _opts, address): Record<string, AttrValue> => {
          const items = current.containers.find((container) => container.id === address.scope)?.items ?? [];
          return {
            role: "list",
            "data-container-id": address.scope,
            "data-drop-target": current.overContainerId === address.scope ? "" : undefined,
            "data-empty": items.length === 0 ? "" : undefined,
          };
        },
      },
      // Shown while the committed container is empty. It stays mounted for the
      // whole drag so a row arriving or leaving never shifts the measured layout.
      empty: {
        tag: "div",
        when: (current, opts, address) =>
          boardOf(opts, current).find((container) => container.id === address.scope)?.items.length === 0,
        state: (current, _opts, address) => ({
          containerId: address.scope,
          over: current.overContainerId === address.scope,
        }),
        attrs: (current, _opts, address): Record<string, AttrValue> => ({
          "data-part": "empty",
          "data-empty-for": address.scope,
          "data-drop-target": current.overContainerId === address.scope ? "" : undefined,
        }),
      },
      handle: {
        tag: "span",
        when: (current, opts, address) => itemAt(boardOf(opts, current), address.scope, address.index) !== undefined,
        state: (current, opts, address) => ({
          id: itemAt(boardOf(opts, current), address.scope, address.index),
          containerId: address.scope,
          index: address.index ?? 0,
        }),
        attrs: (current, opts, address): Record<string, AttrValue> => {
          const id = itemAt(boardOf(opts, current), address.scope, address.index);
          if (id === undefined) return {};
          return {
            "data-part": "handle",
            "data-handle-for": id,
          };
        },
      },
      item: {
        tag: "div",
        role: "listitem",
        selects: (current, opts, address) => {
          const index = address.index ?? 0;
          const committed = boardOf(opts, current);
          const id = itemAt(committed, address.scope, index);
          const transform = id === undefined ? undefined : transformFor(id, address.scope, index, current, opts);
          return [
            id,
            current.phase,
            current.activeId,
            current.overContainerId,
            current.focusedId,
            current.draggingIds,
            opts.selectedIds,
            disabled,
            opts.dragOverlay,
            transform?.x,
            transform?.y,
          ];
        },
        when: (current, opts, address) => itemAt(boardOf(opts, current), address.scope, address.index) !== undefined,
        state: (current, opts, address) => {
          const index = address.index ?? 0;
          const committed = boardOf(opts, current);
          const id = itemAt(committed, address.scope, index);
          const projected = id === undefined
            ? undefined
            : locate(current.containers, id);
          return {
            id,
            containerId: address.scope,
            index,
            projectedContainerId: projected?.containerId,
            projectedIndex: projected?.index,
            phase: current.phase,
            dragging: current.activeId === id,
            travelling: id !== undefined && current.draggingIds.includes(id),
            selected: id !== undefined && validSelection(opts.selectedIds, flatIds(committed)).includes(id),
            overContainer: current.overContainerId === address.scope,
            tabbable: !disabled && id === (current.focusedId ?? flatIds(committed)[0]),
          };
        },
        attrs: (current, opts, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const committed = boardOf(opts, current);
          const id = itemAt(committed, address.scope, index);
          if (id === undefined) return {};
          const overlaid = opts.dragOverlay !== false && current.draggingIds.includes(id) &&
            (current.phase === "dragging" || current.phase === "settling");
          const transform = overlaid ? undefined : transformFor(id, address.scope, index, current, opts);
          const focused = current.focusedId ?? flatIds(committed)[0];
          return {
            role: "listitem",
            "aria-roledescription": "sortable item",
            "aria-describedby": current.instructionsId,
            "data-id": id,
            "data-active": current.activeId === id ? "" : undefined,
            "data-dragging": current.draggingIds.includes(id) ? "" : undefined,
            "data-selected": validSelection(opts.selectedIds, flatIds(committed)).includes(id) ? "" : undefined,
            "data-over-container": current.overContainerId === address.scope ? "" : undefined,
            tabindex: disabled ? undefined : id === focused ? 0 : -1,
            "data-overlaid": overlaid ? "" : undefined,
            style: (() => {
              if (overlaid) return "opacity: 0;";
              if (transform === undefined) return undefined;
              const base = `transform: translate3d(${String(transform.x)}px, ${String(transform.y)}px, 0);`;
              if (opts.reducedMotion === true) return base;
              const glide = current.draggingIds.includes(id) && (current.phase === "settling" || current.input === "keyboard");
              if (glide) {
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
                const easing = opts.gapEasing ?? "ease-out";
                return duration > 0 ? base + ` transition: transform ${String(duration)}ms ${easing};` : base;
              }
              return base;
            })(),
          };
        },
      },
    };
  },
});

function moveBlockTo(
  containers: readonly PrimitiveSortableBoardContainerInput[],
  ids: readonly string[],
  containerId: string,
  index: number,
): readonly PrimitiveSortableBoardContainerInput[] {
  const known = new Set(flatIds(containers));
  const cargo = new Set(ids.filter((id) => known.has(id)));
  const travelling = flatIds(containers).filter((id) => cargo.has(id));
  if (travelling.length === 0) return containers;
  const without = containers.map((container) => ({
    id: container.id,
    items: container.items.filter((id) => !cargo.has(id)),
  }));
  return without.map((container) => {
    if (container.id !== containerId) return container;
    const items = [...container.items];
    items.splice(Math.max(0, Math.min(items.length, index)), 0, ...travelling);
    return { id: container.id, items };
  });
}

/** Where the active row lands for the prospective board, as travel from its
 * activation slot. A forward move in its own container aligns the trailing
 * edge, so rows of different sizes land flush; a row entering another
 * container takes the slot of the row it is inserted before. Slots are found
 * by row id, and a slot a virtual list has not rendered gives no answer. */
function landingDeltaFor(
  activeId: string,
  containers: readonly PrimitiveSortableBoardContainerInput[],
  committed: readonly PrimitiveSortableBoardContainerInput[],
  layout: readonly PrimitiveSortableBoardMeasurement[],
  activationRect: Rect | undefined,
): Point | undefined {
  const targetAt = locate(containers, activeId);
  if (targetAt === undefined) return undefined;
  const base = activationRect ?? measuredItem(layout, activeId)?.item.rect;
  const container = layout.find((candidate) => candidate.id === targetAt.containerId);
  if (base === undefined || container === undefined) return undefined;
  const projected = projectBoardLayout(committed, containers, layout).rects.get(activeId);
  if (projected !== undefined) return { x: projected.x - base.x, y: projected.y - base.y };
  const axis = containerAxis(container);
  const rectOf = (id: string | undefined): Rect | undefined =>
    id === undefined ? undefined : container.items.find((item) => item.id === id)?.rect;

  const committedItems = committed.find((candidate) => candidate.id === targetAt.containerId)?.items ?? [];
  const from = committedItems.indexOf(activeId);
  if (from !== -1) {
    const slot = rectOf(committedItems[targetAt.index]);
    if (slot === undefined) return undefined;
    if (targetAt.index > from) {
      return axis === "vertical"
        ? { x: slot.x - base.x, y: slot.y + slot.height - base.height - base.y }
        : { x: slot.x + slot.width - base.width - base.x, y: slot.y - base.y };
    }
    return { x: slot.x - base.x, y: slot.y - base.y };
  }

  const finalItems = containers[targetAt.containerIndex]?.items ?? [];
  const next = rectOf(finalItems[targetAt.index + 1]);
  if (next !== undefined) return { x: next.x - base.x, y: next.y - base.y };
  const previous = rectOf(finalItems[targetAt.index - 1]);
  if (previous !== undefined) {
    const gap = gapOf(container, axis);
    return axis === "vertical"
      ? { x: previous.x - base.x, y: previous.y + previous.height + gap - base.y }
      : { x: previous.x + previous.width + gap - base.x, y: previous.y - base.y };
  }
  if (finalItems.length !== 1) return undefined;
  const content = container.content ?? container.rect;
  return { x: content.x - base.x, y: content.y - base.y };
}
