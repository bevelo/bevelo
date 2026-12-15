// A strict sortable: one list whose drag is @bevelo/dnd's `createDnd`, the same engine every
// drag in the kit runs on. The primitive holds what the parts render (the phase, the dragged
// rows, the prospective order, the roving tab stop and the last announcement) and the root
// binding drives it from the engine's state. Rows move through the engine's
// `--bevelo-drag-x` / `--bevelo-drag-y`, which the item part's own style consumes.
//
// Multiple containers are ./sortable-board-strict.
//
// @stable

import type { DragMessages } from "@bevelo/dnd/a11y";
import { applyListDrop } from "@bevelo/dnd/apply";
import { resultOf } from "@bevelo/dnd/state";
import type { DragState } from "@bevelo/dnd/state";
import { definePrimitive } from "../primitive";
import type { PartAddress } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { bindSortableList } from "../bindings/sortable-list";
import { itemStyle } from "../bindings/sortable-dnd";

export type PrimitiveSortableStrictOrientation = "vertical" | "horizontal";

export type PrimitiveSortableHitSlop = Partial<Record<"top" | "right" | "bottom" | "left", number>>;

export type PrimitiveSortableStrictCommit = {
  /** The row ids in the order the host should render. */
  readonly ids: string[];
  /** The rows carried by the drop, in payload order. */
  readonly activeIds: readonly string[];
};

export type PrimitiveSortableStrictOptions<Preview = unknown> = {
  /** The row ids in rendered order; the host owns this order. */
  items?: readonly string[];
  /** Called once per drop that changes the order, with the order to render. */
  onSortChange?: (ids: string[]) => void;
  /** Called once per drop that changes the order, with the committed order and the rows that moved. */
  onSortCommit?: (change: PrimitiveSortableStrictCommit) => void;
  /** Enables selection-aware dragging. The host owns the selection; a lift carries it. */
  multiSelect?: boolean;
  /** The host's selected row ids. Selecting is host state; this is read as a plain fact. */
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
  /** Pixels by which the list hit frame extends after scroll clipping. Does not move the rows. */
  hitSlop?: PrimitiveSortableHitSlop;
  /** The point projected onto the row track for pointer hit testing. Default: the preview centre. */
  hitPoint?: "preview-center" | "pointer";
  /** Adapter-specific strategy that chooses what follows the pointer. Default: the pressed row itself. */
  preview?: Preview;
  /** Whether displaced rows animate between slots. */
  animateGaps?: boolean;
  /** Duration of displaced-row gap motion. */
  gapDurationMs?: number;
  /** True makes gap and drop motion instant. */
  reducedMotion?: boolean;
  /** Edge scrolling while a pointer drag is active. */
  autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number };
  orientation?: PrimitiveSortableStrictOrientation;
  activationDistance?: number;
  /** How long the dropped row glides into its slot, in milliseconds. 0 snaps. */
  settleDurationMs?: number;
  /** How long a drop waits for the host to render the new order before the rows go back. */
  patienceMs?: number;
  /** Hold time that can activate a drag. */
  activationDelayMs?: number;
  /** Pointer drift tolerated while waiting for that hold time. */
  activationDelayTolerance?: number;
  /** When true, only a press on the row's handle may start a pointer drag. */
  handleOnly?: boolean;
  disabled?: boolean;
  label?: string;
  id?: string;
  idSeed?: string;
  keyboardInstructions?: string;
};

/** The root part state exposed to render functions. */
export type PrimitiveSortableStrictRootPartState = {
  readonly phase: "idle" | "dragging" | "settling";
  readonly activeId: string | undefined;
  readonly overId: string | undefined;
  readonly order: readonly string[];
  readonly orientation: PrimitiveSortableStrictOrientation;
  readonly disabled: boolean;
};

/** One row part's state, as render functions and row snippets see it. */
export type PrimitiveSortableStrictItemPartState = {
  readonly id: string | undefined;
  readonly index: number;
  readonly phase: "idle" | "dragging" | "settling";
  readonly dragging: boolean;
  readonly travelling: boolean;
  readonly selected: boolean;
  readonly over: boolean;
  readonly disabled: boolean;
  readonly tabbable: boolean;
};

export type PrimitiveSortableStrictState = {
  phase: "idle" | "dragging" | "settling";
  activeId: string | undefined;
  /** The rows travelling with the active row. Empty while idle. */
  draggingIds: readonly string[];
  /** The row whose slot the active row would take. */
  overId: string | undefined;
  focusedId: string | undefined;
  input: "pointer" | "keyboard" | undefined;
  /** The prospective order while dragging; the host's order otherwise. */
  order: readonly string[];
  instructionsId: string;
  announcement: string | undefined;
  /** Bumped even when the same sentence repeats, so the adapter can rewrite the live region. */
  announcementToken: number;
};

export interface PrimitiveSortableStrictKeyInput {
  readonly key: string;
  readonly id?: string;
}

export interface PrimitiveSortableStrictEffects {
  readonly preventDefault: boolean;
  readonly focusItem?: string;
}

/** What the binding hands the primitive: an engine state change and what it announces. */
export interface PrimitiveSortableDragInput {
  readonly state: DragState<"move">;
  readonly message?: string | undefined;
}

export interface PrimitiveSortableStrictApi {
  /** Mirrors an engine state change; the root binding calls it. */
  drag(input: PrimitiveSortableDragInput): void;
  /** Connects the engine `cancel` reaches; the root binding calls it. Returns the disconnect. */
  connect(engine: { cancel(): void }): () => void;
  /** Roving focus over the rows while no drag runs. Space and Enter lift through the engine. */
  keyDown(input: PrimitiveSortableStrictKeyInput): PrimitiveSortableStrictEffects;
  /** A row received DOM focus; the roving tab stop follows it. */
  focusIn(input: { readonly id?: string }): void;
  order(): string[];
  cancel(): void;
}

const DEFAULT_KEYBOARD_INSTRUCTIONS =
  "Press Space or Enter to lift an item, use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.";
const INSTRUCTIONS_STYLE =
  "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap";
const NONE: readonly string[] = [];

function itemsOf(options: PrimitiveSortableStrictOptions): readonly string[] {
  return Array.isArray(options.items) ? options.items : NONE;
}

function orientationOf(options: PrimitiveSortableStrictOptions): PrimitiveSortableStrictOrientation {
  return options.orientation === "horizontal" ? "horizontal" : "vertical";
}

function instructionsIdOf(options: PrimitiveSortableStrictOptions): string {
  const host = options.id ?? "";
  if (host !== "") return host + "-instructions";
  return generateId("strict-sortable-instructions", options.idSeed);
}

function itemAt(options: PrimitiveSortableStrictOptions, address: PartAddress): string | undefined {
  const ids = itemsOf(options);
  if (address.id !== undefined) return address.id;
  return ids[address.index ?? 0];
}

function itemIndexAt(options: PrimitiveSortableStrictOptions, id: string | undefined, fallback: number | undefined): number {
  if (id !== undefined) {
    const index = itemsOf(options).indexOf(id);
    if (index >= 0) return index;
  }
  return fallback ?? 0;
}

function rovingStop(ids: readonly string[], focused: string | undefined): string | undefined {
  if (focused !== undefined && ids.includes(focused)) return focused;
  return ids[0];
}

function focusStep(key: string, orientation: PrimitiveSortableStrictOrientation): number {
  if (key === (orientation === "vertical" ? "ArrowDown" : "ArrowRight")) return 1;
  if (key === (orientation === "vertical" ? "ArrowUp" : "ArrowLeft")) return -1;
  return 0;
}

function selectedOf(options: PrimitiveSortableStrictOptions): readonly string[] {
  if (options.multiSelect !== true || !Array.isArray(options.selectedIds)) return NONE;
  const ids = new Set(itemsOf(options));
  return options.selectedIds.filter((id) => ids.has(id));
}

/** The order a drag state proposes for `ids`: its drop applied, or `ids` while it has none. */
function orderFor(ids: readonly string[], state: DragState<"move">): readonly string[] {
  const result = resultOf(state);
  return result === null ? ids : applyListDrop(ids, result, { key: String });
}

export const sortableStrictPrimitive = /* @__PURE__ */ definePrimitive<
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
    onSortCommit: "callback",
    multiSelect: "boolean",
    selectedIds: "list",
    onSelectionChange: "callback",
    announcements: "value",
    orientation: "string",
    activationDistance: "number",
    settleDurationMs: "number",
    patienceMs: "number",
    activationDelayMs: "number",
    activationDelayTolerance: "number",
    itemLabel: "callback",
    disabledIds: "list",
    hysteresis: "number",
    hitSlop: "value",
    hitPoint: "string",
    preview: "value",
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
    draggingIds: NONE,
    overId: undefined,
    focusedId: itemsOf(options)[0],
    input: undefined,
    order: itemsOf(options),
    instructionsId: instructionsIdOf(options),
    announcement: undefined,
    announcementToken: 0,
  }),
  sync: (options, state) => {
    const ids = itemsOf(options);
    return {
      focusedId: state.focusedId !== undefined && ids.includes(state.focusedId) ? state.focusedId : ids[0],
      ...(state.phase === "idle" ? { order: ids } : {}),
    };
  },
  api: ({ get, set, options, emit }) => {
    let engine: { cancel(): void } | undefined;
    return {
      drag({ state, message }) {
        const previous = get();
        const ids = itemsOf(options());
        const said = message === undefined || message === ""
          ? {}
          : { announcement: message, announcementToken: previous.announcementToken + 1 };
        if (state.phase === "idle") {
          set({ phase: "idle", activeId: undefined, draggingIds: NONE, overId: undefined, input: undefined, order: ids, ...said });
          return;
        }
        const activeId = state.source.primary;
        if (previous.phase === "idle" && options().multiSelect === true && !selectedOf(options()).includes(activeId)) {
          emit("onSelectionChange", [activeId]);
        }
        const order = orderFor(ids, state);
        const moved = resultOf(state) !== null;
        set({
          phase: state.phase === "dragging" ? "dragging" : "settling",
          activeId,
          draggingIds: state.source.carried,
          overId: moved ? ids[order.indexOf(activeId)] : undefined,
          input: state.phase === "dragging" ? state.input : previous.input,
          order,
          focusedId: activeId,
          ...said,
        });
      },
      connect(next) {
        engine = next;
        return () => {
          if (engine === next) engine = undefined;
        };
      },
      keyDown(input) {
        if (options().disabled === true || get().phase !== "idle") return { preventDefault: false };
        const ids = itemsOf(options());
        const current = rovingStop(ids, input.id ?? get().focusedId);
        const index = current === undefined ? -1 : ids.indexOf(current);
        const step = focusStep(input.key, orientationOf(options()));
        const next = input.key === "Home" ? ids[0]
          : input.key === "End" ? ids[ids.length - 1]
          : step === 0 ? undefined
          : ids[Math.min(ids.length - 1, Math.max(0, index + step))];
        if (next === undefined) return { preventDefault: false };
        set({ focusedId: next });
        return { preventDefault: true, focusItem: next };
      },
      focusIn(input) {
        const id = input.id;
        if (id !== undefined && itemsOf(options()).includes(id)) set({ focusedId: id });
      },
      order() {
        return [...get().order];
      },
      cancel() {
        engine?.cancel();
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
        state: (current, opts): PrimitiveSortableStrictRootPartState => ({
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
        when: (_current, opts, address) => itemAt(opts, address) !== undefined,
        state: (_current, opts, address) => {
          const id = itemAt(opts, address);
          return {
            id,
            index: itemIndexAt(opts, id, address.index),
          };
        },
        attrs: (_current, opts, address): Record<string, AttrValue> => {
          const id = itemAt(opts, address);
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
          const id = itemAt(opts, address);
          return [
            id,
            itemIndexAt(opts, id, address.index),
            current.phase,
            current.activeId,
            current.overId,
            current.focusedId,
            current.draggingIds,
            opts.selectedIds,
            opts.disabledIds,
            opts.disabled === true,
          ];
        },
        when: (_current, opts, address) => itemAt(opts, address) !== undefined,
        state: (current, opts, address): PrimitiveSortableStrictItemPartState => {
          const index = address.index ?? 0;
          const id = itemAt(opts, address);
          const disabled = opts.disabled === true || (id !== undefined && opts.disabledIds?.includes(id) === true);
          return {
            id,
            index: itemIndexAt(opts, id, index),
            phase: current.phase,
            dragging: current.activeId === id,
            travelling: id !== undefined && current.draggingIds.includes(id),
            selected: id !== undefined && selectedOf(opts).includes(id),
            over: current.overId === id,
            disabled,
            tabbable: opts.disabled !== true && id === rovingStop(itemsOf(opts), current.focusedId),
          };
        },
        attrs: (current, opts, address): Record<string, AttrValue> => {
          const id = itemAt(opts, address);
          if (id === undefined) return {};
          const travelling = current.draggingIds.includes(id);
          const dragging = current.phase === "dragging";
          const disabled = opts.disabled === true || opts.disabledIds?.includes(id) === true;
          const gap = opts.gapDurationMs ?? 0;
          const glides = dragging && !travelling && opts.animateGaps !== false && opts.reducedMotion !== true && gap > 0;
          return {
            role: "listitem",
            "aria-roledescription": "sortable item",
            "aria-describedby": current.instructionsId,
            "data-id": id,
            "data-active": current.activeId === id ? "" : undefined,
            "data-dragging": travelling ? "" : undefined,
            "data-selected": selectedOf(opts).includes(id) ? "" : undefined,
            "data-over": current.overId === id ? "" : undefined,
            "aria-disabled": disabled ? "true" : undefined,
            "data-disabled": disabled ? "" : undefined,
            tabindex: opts.disabled === true ? undefined : id === rovingStop(itemsOf(opts), current.focusedId) ? 0 : -1,
            // The active row follows the pointer itself; the rest of the cargo hides while it travels.
            style: itemStyle(glides ? String(gap) + "ms ease-out" : undefined, dragging && travelling && current.activeId !== id),
          };
        },
      },
    };
  },
  agent: {
    actions: {},
    contract: ({ api }) => ({
      state: () => JSON.stringify(api.order()),
      restore: () => false,
    }),
  },
});
