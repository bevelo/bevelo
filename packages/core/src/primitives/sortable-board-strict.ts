// A strict multi-container sortable. The drag is @bevelo/dnd's `createDnd` with
// `boardZones()`: each rendered container is a zone, and the committed value is the item
// order of every container. The primitive holds what the parts render (the phase, the
// travelling rows, the prospective board, the roving tab stop and the last announcement)
// and the root binding drives it from the engine's state.
//
// @stable

import type { DragMessages } from "@bevelo/dnd/a11y";
import { applyBoardDrop } from "@bevelo/dnd/apply";
import { resultOf } from "@bevelo/dnd/state";
import type { DropResult } from "@bevelo/dnd/state";
import type { TrackSource } from "@bevelo/runtime/scroll";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { bindSortableBoard } from "../bindings/sortable-board";
import { itemStyle } from "../bindings/sortable-dnd";
import type { PrimitiveSortableDragInput } from "./sortable-strict";

export interface PrimitiveSortableBoardContainerInput {
  readonly id: string;
  readonly items: readonly string[];
}

export type PrimitiveSortableBoardCommit = {
  /** The containers in the order the host should render. */
  readonly containers: readonly PrimitiveSortableBoardContainerInput[];
  /** The rows carried by the drop, in payload order. */
  readonly activeIds: readonly string[];
};

export type PrimitiveSortableBoardOptions<Preview = unknown> = {
  /** The board the host controls. Present, the host owns the order and must apply `onBoardChange`. */
  containers?: readonly PrimitiveSortableBoardContainerInput[];
  /** The starting board when the host does not control it; drops then commit locally. */
  defaultContainers?: readonly PrimitiveSortableBoardContainerInput[];
  /** Called once per drop that changes the board, with the board to render. */
  onBoardChange?: (containers: readonly PrimitiveSortableBoardContainerInput[]) => void;
  /** Called once per drop that changes the board, with the committed board and the rows that moved. */
  onBoardCommit?: (change: PrimitiveSortableBoardCommit) => void;
  /** Enables selection-aware dragging. The host owns selection; a lift carries it. */
  multiSelect?: boolean;
  /** The host's selected row ids. */
  selectedIds?: readonly string[];
  /** Called when a lift from an unselected row collapses the selection to that row. */
  onSelectionChange?: (ids: string[]) => void;
  /** Screen-reader copy, over @bevelo/dnd's English messages. */
  announcements?: Partial<DragMessages>;
  /** Resolves a row's accessible name in announcements. Default: the row id. */
  itemLabel?: (id: string) => string;
  /** Rows that render and take part in geometry but cannot start a drag. */
  disabledIds?: readonly string[];
  /** Pointer overlap required before hit testing leaves the prior slot, in pixels. */
  hysteresis?: number;
  /** The point projected onto the row track for pointer hit testing. Default: the preview centre. */
  hitPoint?: "preview-center" | "pointer";
  /** Adapter-specific strategy that chooses what follows the pointer. Default: `dragOverlay` chooses a clone or the pressed row. */
  preview?: Preview;
  /** How containers are arranged. Vertical containers read as one top-to-bottom sequence. */
  containerFlow?: "horizontal" | "vertical";
  /** What a release outside every container does: put the row back, or drop it in the nearest container. Default: cancel. */
  dropOutside?: "cancel" | "nearest";
  /** Whether displaced rows animate between slots. */
  animateGaps?: boolean;
  /** Duration of displaced-row gap motion. */
  gapDurationMs?: number;
  /** CSS easing for displaced-row gap motion. */
  gapEasing?: string;
  /** True makes gap and drop motion instant. */
  reducedMotion?: boolean;
  /** Edge scrolling while a pointer drag is active. */
  autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number };
  /**
   * How a drop lands: a settle strategy from @bevelo/dnd, such as `springSettle()`. Without
   * it a positive `settleDurationMs` glides on the Web Animations API, and 0 snaps.
   */
  motion?: unknown;
  /**
   * A virtualizer per container, for columns that render only a window of their rows: every
   * row stays a drop target, carried rows stay mounted, and a keyboard step reveals its slot.
   */
  sourceFor?: (containerId: string) => TrackSource | undefined;
  activationDistance?: number;
  /** How long the dropped card glides into its slot without a `motion`, in milliseconds. */
  settleDurationMs?: number;
  /** How long a drop waits for the host to render the new board before the rows go back. */
  patienceMs?: number;
  /** Hold time that can activate a drag. */
  activationDelayMs?: number;
  /** Pointer drift tolerated while waiting for that hold time. */
  activationDelayTolerance?: number;
  /** When true, only a press on the row's handle may start a pointer drag. */
  handleOnly?: boolean;
  /**
   * When true (the default) a lifted copy of the card follows the pointer above the page and
   * the card itself hides in its slot, so a card crossing into another scrolling container is
   * never clipped. False moves the card itself.
   */
  dragOverlay?: boolean;
  disabled?: boolean;
  label?: string;
  id?: string;
  idSeed?: string;
  keyboardInstructions?: string;
};

export type PrimitiveSortableBoardState = {
  phase: "idle" | "dragging" | "settling";
  activeId: string | undefined;
  /** The rows travelling with the active row. Empty while idle. */
  draggingIds: readonly string[];
  activeContainerId: string | undefined;
  overContainerId: string | undefined;
  /** Insertion slot in the target container, among its rows that do not travel. */
  overIndex: number | undefined;
  focusedId: string | undefined;
  input: "pointer" | "keyboard" | undefined;
  /** The prospective board while dragging/settling; the committed board while idle. */
  containers: readonly PrimitiveSortableBoardContainerInput[];
  /** The board an uncontrolled host last committed; unused while `containers` is controlled. */
  uncontrolled: readonly PrimitiveSortableBoardContainerInput[];
  instructionsId: string;
  announcement: string | undefined;
  /** Bumped even when the same sentence repeats, so the adapter can rewrite the live region. */
  announcementToken: number;
};

export interface PrimitiveSortableBoardKeyInput {
  readonly key: string;
  readonly id?: string;
  /** Whether the row reads right to left, which flips Left and Right between containers. */
  readonly rtl?: boolean;
}

export interface PrimitiveSortableBoardEffects {
  readonly preventDefault: boolean;
  readonly focusItem?: string;
}

export interface PrimitiveSortableBoardApi {
  /** Mirrors an engine state change; the root binding calls it. */
  drag(input: PrimitiveSortableDragInput): void;
  /** Commits a drop: the host hears the new board, and an uncontrolled board adopts it. */
  drop(result: DropResult<"move">): void;
  /** Connects the engine `cancel` reaches; the root binding calls it. Returns the disconnect. */
  connect(engine: { cancel(): void }): () => void;
  /** Roving focus over the cards while no drag runs. Space and Enter lift through the engine. */
  keyDown(input: PrimitiveSortableBoardKeyInput): PrimitiveSortableBoardEffects;
  /** A row received DOM focus; the roving tab stop follows it. */
  focusIn(input: { readonly id?: string }): void;
  /** The prospective board while dragging, or the committed board while idle. */
  containers(): readonly PrimitiveSortableBoardContainerInput[];
  /** The committed board: the controlled prop, or the uncontrolled copy. */
  value(): readonly PrimitiveSortableBoardContainerInput[];
  cancel(): void;
}

const DEFAULT_KEYBOARD_INSTRUCTIONS =
  "Press Space or Enter to lift an item, use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.";
const INSTRUCTIONS_STYLE =
  "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap";
const NONE: readonly string[] = [];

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

function selectedOf(options: PrimitiveSortableBoardOptions, board: readonly PrimitiveSortableBoardContainerInput[]): readonly string[] {
  if (options.multiSelect !== true || !Array.isArray(options.selectedIds)) return NONE;
  const chosen = options.selectedIds;
  return flatIds(board).filter((id) => chosen.includes(id));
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

function itemAt(
  board: readonly PrimitiveSortableBoardContainerInput[],
  containerScope: string | undefined,
  index: number | undefined,
  id: string | undefined,
): string | undefined {
  if (id !== undefined) return id;
  return board.find((candidate) => candidate.id === containerScope)?.items[index ?? 0];
}

function itemIndexAt(
  board: readonly PrimitiveSortableBoardContainerInput[],
  id: string | undefined,
  fallback: number | undefined,
): number {
  return locate(board, id)?.index ?? fallback ?? 0;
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
  flow: "horizontal" | "vertical" | undefined,
): string | undefined {
  if (flow === "vertical") {
    const ids = containers.flatMap((container) => container.items);
    const first = ids[0];
    if (first === undefined) return undefined;
    const at = ids.indexOf(focusedId ?? first);
    const index = at < 0 ? 0 : at;
    if (key === "ArrowDown") return ids[Math.min(ids.length - 1, index + 1)];
    if (key === "ArrowUp") return ids[Math.max(0, index - 1)];
    if (key === "Home") return first;
    if (key === "End") return ids[ids.length - 1];
    return undefined;
  }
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

/** `board` with a drop applied, every container in its place. */
function boardWith(
  board: readonly PrimitiveSortableBoardContainerInput[],
  result: DropResult<"move"> | null,
): readonly PrimitiveSortableBoardContainerInput[] {
  if (result === null) return board;
  const columns = Object.fromEntries(board.map((container) => [container.id, container.items]));
  const next = applyBoardDrop(columns, result, { key: String });
  return board.map((container) => next[container.id] === container.items ? container : { id: container.id, items: next[container.id] ?? [] });
}

export const sortableBoardStrictPrimitive = /* @__PURE__ */ definePrimitive<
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
    onBoardCommit: "callback",
    multiSelect: "boolean",
    selectedIds: "list",
    onSelectionChange: "callback",
    announcements: "value",
    activationDistance: "number",
    settleDurationMs: "number",
    patienceMs: "number",
    activationDelayMs: "number",
    activationDelayTolerance: "number",
    itemLabel: "callback",
    disabledIds: "list",
    hysteresis: "number",
    hitPoint: "string",
    preview: "value",
    containerFlow: "string",
    dropOutside: "string",
    handleOnly: "boolean",
    dragOverlay: "boolean",
    animateGaps: "boolean",
    gapDurationMs: "number",
    gapEasing: "string",
    reducedMotion: "boolean",
    autoScroll: "value",
    motion: "value",
    sourceFor: "callback",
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
      draggingIds: NONE,
      activeContainerId: undefined,
      overContainerId: undefined,
      overIndex: undefined,
      focusedId: board[0]?.items[0],
      input: undefined,
      containers: board,
      uncontrolled: board,
      instructionsId: instructionsIdOf(options),
      announcement: undefined,
      announcementToken: 0,
    };
  },
  sync: (options, state) => {
    const committed = boardOf(options, state);
    const ids = flatIds(committed);
    return {
      focusedId: state.focusedId !== undefined && ids.includes(state.focusedId) ? state.focusedId : ids[0],
      ...(state.phase === "idle" ? { containers: committed } : {}),
    };
  },
  api: ({ get, set, options, emit }) => {
    let engine: { cancel(): void } | undefined;
    const board = (): readonly PrimitiveSortableBoardContainerInput[] => boardOf(options(), get());
    return {
      drag({ state, message }) {
        const previous = get();
        const committed = board();
        const said = message === undefined || message === ""
          ? {}
          : { announcement: message, announcementToken: previous.announcementToken + 1 };
        if (state.phase === "idle") {
          set({
            phase: "idle",
            activeId: undefined,
            draggingIds: NONE,
            activeContainerId: undefined,
            overContainerId: undefined,
            overIndex: undefined,
            input: undefined,
            containers: committed,
            ...said,
          });
          return;
        }
        const activeId = state.source.primary;
        if (previous.phase === "idle" && options().multiSelect === true && !selectedOf(options(), committed).includes(activeId)) {
          emit("onSelectionChange", [activeId]);
        }
        const target = state.phase === "dragging" && state.target?.kind === "gap" ? state.target : undefined;
        set({
          phase: state.phase === "dragging" ? "dragging" : "settling",
          activeId,
          draggingIds: state.source.carried,
          activeContainerId: state.source.zoneId,
          ...(state.phase === "dragging"
            ? { overContainerId: state.hit?.zoneId, overIndex: target?.index, input: state.input }
            : {}),
          containers: boardWith(committed, resultOf(state)),
          focusedId: activeId,
          ...said,
        });
      },
      drop(result) {
        const next = boardWith(board(), result);
        if (!Array.isArray(options().containers)) set({ uncontrolled: next });
        emit("onBoardChange", next);
        emit("onBoardCommit", { containers: next, activeIds: result.ids });
      },
      connect(next) {
        engine = next;
        return () => {
          if (engine === next) engine = undefined;
        };
      },
      keyDown(input) {
        if (options().disabled === true || get().phase !== "idle") return { preventDefault: false };
        const next = focusTarget(board(), input.id ?? get().focusedId, input.key, input.rtl, options().containerFlow);
        if (next === undefined) return { preventDefault: false };
        set({ focusedId: next });
        return { preventDefault: true, focusItem: next };
      },
      focusIn(input) {
        const id = input.id;
        if (id !== undefined && flatIds(board()).includes(id)) set({ focusedId: id });
      },
      containers() {
        return get().containers;
      },
      value() {
        return board();
      },
      cancel() {
        engine?.cancel();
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
          role: "listitem",
          "data-part": "empty",
          "data-empty-for": address.scope,
          "data-drop-target": current.overContainerId === address.scope ? "" : undefined,
        }),
      },
      handle: {
        tag: "span",
        when: (current, opts, address) => itemAt(boardOf(opts, current), address.scope, address.index, address.id) !== undefined,
        state: (current, opts, address) => {
          const committed = boardOf(opts, current);
          const id = itemAt(committed, address.scope, address.index, address.id);
          return {
            id,
            containerId: address.scope,
            index: itemIndexAt(committed, id, address.index),
          };
        },
        attrs: (current, opts, address): Record<string, AttrValue> => {
          const id = itemAt(boardOf(opts, current), address.scope, address.index, address.id);
          if (id === undefined) return {};
          return {
            "data-part": "handle",
            "data-handle-for": id,
            "aria-hidden": "true",
          };
        },
      },
      item: {
        tag: "div",
        role: "listitem",
        selects: (current, opts, address) => {
          const committed = boardOf(opts, current);
          const id = itemAt(committed, address.scope, address.index ?? 0, address.id);
          const at = locate(committed, id);
          return [
            id,
            at?.containerId,
            at?.index ?? address.index ?? 0,
            current.phase,
            current.activeId,
            current.overContainerId,
            current.focusedId,
            current.draggingIds,
            opts.selectedIds,
            opts.disabledIds,
            disabled,
            opts.dragOverlay,
          ];
        },
        when: (current, opts, address) => itemAt(boardOf(opts, current), address.scope, address.index, address.id) !== undefined,
        state: (current, opts, address) => {
          const index = address.index ?? 0;
          const committed = boardOf(opts, current);
          const id = itemAt(committed, address.scope, index, address.id);
          const projected = id === undefined ? undefined : locate(current.containers, id);
          const itemDisabled = disabled || (id !== undefined && opts.disabledIds?.includes(id) === true);
          return {
            id,
            containerId: address.scope,
            index: itemIndexAt(committed, id, index),
            projectedContainerId: projected?.containerId,
            projectedIndex: projected?.index,
            phase: current.phase,
            dragging: current.activeId === id,
            travelling: id !== undefined && current.draggingIds.includes(id),
            selected: id !== undefined && selectedOf(opts, committed).includes(id),
            overContainer: current.overContainerId === address.scope,
            disabled: itemDisabled,
            tabbable: !disabled && id === (current.focusedId ?? flatIds(committed)[0]),
          };
        },
        attrs: (current, opts, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const committed = boardOf(opts, current);
          const id = itemAt(committed, address.scope, index, address.id);
          if (id === undefined) return {};
          const travelling = current.draggingIds.includes(id);
          const dragging = current.phase === "dragging";
          const overlaid = opts.dragOverlay !== false;
          const itemDisabled = disabled || opts.disabledIds?.includes(id) === true;
          const gap = opts.gapDurationMs ?? 0;
          const glides = dragging && !travelling && opts.animateGaps !== false && opts.reducedMotion !== true && gap > 0;
          const focused = current.focusedId ?? flatIds(committed)[0];
          return {
            role: "listitem",
            "aria-roledescription": "sortable item",
            "aria-describedby": current.instructionsId,
            "data-id": id,
            "data-active": current.activeId === id ? "" : undefined,
            "data-dragging": travelling ? "" : undefined,
            "data-selected": selectedOf(opts, committed).includes(id) ? "" : undefined,
            "data-over-container": current.overContainerId === address.scope ? "" : undefined,
            "aria-disabled": itemDisabled ? "true" : undefined,
            "data-disabled": itemDisabled ? "" : undefined,
            tabindex: disabled ? undefined : id === focused ? 0 : -1,
            "data-overlaid": overlaid && travelling && dragging ? "" : undefined,
            // With the overlay every travelling card hides; without it the active card moves itself.
            style: itemStyle(
              glides ? String(gap) + "ms " + (opts.gapEasing ?? "ease-out") : undefined,
              dragging && travelling && (overlaid || current.activeId !== id),
            ),
          };
        },
      },
    };
  },
});
