// A resizable panel group on the headless kernel.
//
// The layout is a list of percentages that always sums to 100. A move grows
// the panel on one side of a handle and shrinks the other side from the handle
// outward, so a panel at its minimum passes the rest on to the next one, and a
// collapsible panel snaps shut rather than stopping at a size it does not
// allow. The pure maths behind all of that is in resizable-layout.ts; this
// module owns the state, the gestures and what the parts say.
//
// A gesture reports twice: `onLayoutChange` on every frame of a drag and every
// key, which the host may cancel, and `onLayoutCommit` once the gesture ends.
//
// The kernel has no element, so the facts only the document has arrive through
// the slot bindings: `setSpace` carries the pixels the panels share, which is
// what turns a size in pixels into a percentage, and the drag is fed deltas in
// percent by the pointer binding.
//
// Parts:
//
//   root     role=group; the flex row or column.
//   panel    one per entry, addressed by index; its flex basis is its size.
//   handle   one per gap, addressed by index; a `role=separator` window
//            splitter carrying the pair's reachable range and the key handlers.
//
// `data-part="resizable"` on the root is load-bearing: the pointer bindings
// find the group through it, and a host stylesheet can select it.
//
// @stable

import {
  bindResizableHandle,
  bindResizablePanel,
  bindResizableRoot,
  resizableKeyDirection,
} from "../bindings/media-range-behavior";
import { shallowEqualArray } from "@bevelo/runtime/equal";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails, ChangeSource } from "../kernel/details";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { roundNumber } from "../foundation/number";
import {
  boundsOf,
  carriedLayout,
  collapsibleAt,
  endMove,
  fitLayout,
  handleRange,
  homeMove,
  isAbsoluteSize,
  isSizeCollapsed,
  keyMove,
  openPanels,
  resizeLayoutAt,
  resizeLayoutPanel,
  sameLayout,
  sameSize,
  sizeToPercent,
  startingLayout,
} from "./resizable-layout";
import type { ResizableBounds } from "./resizable-layout";
import { loadResizableLayout, saveResizableLayout } from "./resizable-logic";
import type {
  ResizableDirection,
  ResizablePanel,
  ResizableSize,
  ResizableStorage,
} from "./resizable-logic";

/** Why a group's layout wants to change. */
export type ResizableLayoutChangeReason = "drag" | "step-key" | "collapse" | "resize" | "imperative";

/** What `onLayoutChange` receives after the layout. */
export type ResizableLayoutChangeDetails = ChangeDetails<ResizableLayoutChangeReason>;

/** What `onLayoutCommit` receives after the layout. */
export type ResizableLayoutCommitDetails = {
  readonly reason: ResizableLayoutChangeReason;
  readonly event?: unknown;
  readonly source: ChangeSource;
};

export type PrimitiveResizableOptions = {
  /** Axis the panels are laid out along. */
  direction?: ResizableDirection;
  /** The panels, in render order. At least two makes separators meaningful. */
  panels?: readonly ResizablePanel[];
  /** Each panel's size in percent, in panel order. Pass it to control the group. */
  layout?: readonly number[];
  /** The layout at first, when the group is not controlled. */
  defaultLayout?: readonly number[];
  /** Which handles are disabled on their own, by handle index. A move stops at one. */
  locked?: readonly boolean[];
  /** Refuses drags and key moves; the separators leave the tab path. */
  disabled?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /** How far an arrow key moves a handle, in percent. */
  step?: number;
  /** How far Shift with an arrow key moves a handle, in percent. */
  largeStep?: number;
  /** Saves the layout under this key when a gesture completes, and restores it. */
  autoSaveId?: string;
  /** Where `autoSaveId` saves. The adapter passes the browser's local storage. */
  storage?: ResizableStorage;
  /** Reports the sizes, in percent, whenever the layout changes. */
  onResize?: (sizes: number[]) => void;
  /** Reports every change, including each frame of a drag. `details.cancel()` keeps the layout. */
  onLayoutChange?: (layout: number[], details: ResizableLayoutChangeDetails) => void;
  /** Reports once a gesture that changed the layout ends. */
  onLayoutCommit?: (layout: number[], details: ResizableLayoutCommitDetails) => void;
};

export type PrimitiveResizableState = {
  /** The sizes as rendered, in percent, summing to 100. */
  layout: readonly number[];
  /** What each panel allows, with its sizes resolved against `space`. */
  bounds: readonly ResizableBounds[];
  /** The panels' ids, in order. */
  ids: readonly string[];
  /** The pixels the panels share, as last measured. */
  space: number;
  dragging: boolean;
  /** Which separator owns the gesture; undefined while idle. */
  dragIndex: number | undefined;
  /** Which separator the pointer is on or beside; undefined while none is. */
  hoverIndex: number | undefined;
  disabled: boolean;
  direction: ResizableDirection;
  step: number;
  largeStep: number;
  locked: readonly boolean[];
  /** The panel-list signature the layout was seeded from (sync uses it). */
  signature: string;
};

/** Options for a write through the api. */
export type ResizableWriteOptions = {
  readonly reason?: ResizableLayoutChangeReason;
  readonly event?: unknown;
};

export type PrimitiveResizableApi = {
  /** The sizes as rendered, in percent, summing to 100. */
  sizes(): number[];
  /** The same list as `sizes()`, under the name layout-minded hosts look for. */
  getLayout(): number[];
  /** Sets every size at once; the result fits the panels' bounds and sums to 100. */
  setLayout(layout: readonly number[], write?: ResizableWriteOptions): boolean;
  /** Moves the panels around a separator by a delta, or to one of its edges. */
  adjust(index: number, move: number | "min" | "max"): void;
  /** Resizes one panel by its id or index; its neighbours give or take the difference. */
  resize(panel: string | number, size: ResizableSize, write?: ResizableWriteOptions): boolean;
  /** Collapses a collapsible panel. Returns whether it collapsed. */
  collapse(panel: string | number, write?: ResizableWriteOptions): boolean;
  /** Expands a collapsed panel to the size it had, or its minimum. */
  expand(panel: string | number, write?: ResizableWriteOptions): boolean;
  /** Whether a panel is down at its collapsed size. */
  isCollapsed(panel: string | number): boolean;
  /** The interval a separator can reach, in percent. */
  range(index: number): { readonly now: number; readonly min: number; readonly max: number };
  /** The pixels the panels share, measured by the root's binding. */
  setSpace(space: number): void;
  /** Starts a drag on a separator; false when it refuses the press. */
  beginDrag(index: number): boolean;
  /** Feeds the drag a distance from where it started, in percent of the space. */
  dragBy(delta: number, event?: unknown): void;
  /** Ends the drag; `restore` puts the layout back where the drag started. */
  endDrag(restore?: boolean, event?: unknown): void;
  /** Collapses or expands the panel a separator's Enter acts on. */
  toggleAt(index: number, event?: unknown): void;
  /** Reports which separator the pointer is on or beside. */
  setHover(index: number | undefined): void;
  /** Whether a separator refuses input, through the group or its own flag. */
  isLocked(index: number): boolean;
  /** Acts on a key pressed on a separator; true when the group used it. */
  keyDown(index: number, key: string, shift: boolean, rtl: boolean, event?: unknown): boolean;
  /** Completes what the held keys changed, once they come up. */
  commitKeys(event?: unknown): void;
};

/** Changes when the host's panel list changes, so the layout can be re-seeded. */
function signatureOf(panels: readonly ResizablePanel[]): string {
  return panels
    .map((panel) =>
      [
        panel.id,
        panel.defaultSize ?? "",
        panel.min ?? "",
        panel.max ?? "",
        panel.collapsible === true ? "c" : "",
        panel.collapsedSize ?? "",
        panel.inertWhenCollapsed === false ? "live" : "",
      ].join(":"),
    )
    .join("|");
}

function boundsFor(panels: readonly ResizablePanel[], space: number): ResizableBounds[] {
  return panels.map((panel) => boundsOf(panel, space));
}

/** A step a host left out, or wrote as something other than a positive number. */
function stepOf(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Whether any of a panel's sizes needs the group's pixels to resolve. */
function needsSpace(panels: readonly ResizablePanel[]): boolean {
  return panels.some(
    (panel) =>
      isAbsoluteSize(panel.min) ||
      isAbsoluteSize(panel.max) ||
      isAbsoluteSize(panel.defaultSize) ||
      isAbsoluteSize(panel.collapsedSize),
  );
}

/**
 * Where a fresh set of panels starts: the controlled layout, the saved one,
 * `defaultLayout`, or each panel's own size.
 */
function seedLayout(
  options: PrimitiveResizableOptions,
  ids: readonly string[],
  bounds: readonly ResizableBounds[],
): readonly number[] {
  if (options.layout?.length === ids.length) return options.layout;
  const saved =
    options.autoSaveId === undefined
      ? undefined
      : loadResizableLayout(options.autoSaveId, ids, options.storage);
  if (saved !== undefined) return fitLayout(saved, bounds);
  if (options.defaultLayout?.length === ids.length) return fitLayout(options.defaultLayout, bounds);
  return startingLayout(bounds);
}

/** How long a controlled host has to pass a layout back before a gesture completes without it. */
const OWNER_TIMEOUT = 100;

export const resizablePrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveResizableOptions,
  PrimitiveResizableState,
  PrimitiveResizableApi
>({
  name: "resizable",
  defaults: {
    direction: "horizontal",
    panels: [],
    disabled: false,
    label: "",
    step: 1,
    largeStep: 10,
  },
  options: {
    direction: "string",
    panels: "list",
    layout: "list",
    defaultLayout: "list",
    locked: "list",
    disabled: "boolean",
    label: "string",
    step: "number",
    largeStep: "number",
    autoSaveId: "string",
    storage: "value",
    onResize: "callback",
    onLayoutChange: "callback",
    onLayoutCommit: "callback",
  },
  controlled: ["layout"],
  live: ["layout", "hoverIndex"],
  state: (options) => {
    const panels = options.panels ?? [];
    const bounds = boundsFor(panels, 0);
    const ids = panels.map((panel) => panel.id);
    return {
      layout: seedLayout(options, ids, bounds),
      bounds,
      ids,
      space: 0,
      dragging: false,
      dragIndex: undefined,
      hoverIndex: undefined,
      disabled: options.disabled === true,
      direction: options.direction === "vertical" ? "vertical" : "horizontal",
      step: stepOf(options.step, 1),
      largeStep: stepOf(options.largeStep, 10),
      locked: options.locked ?? [],
      signature: signatureOf(panels),
    };
  },
  sync: (options, state) => {
    const panels = options.panels ?? [];
    const locked = options.locked ?? [];
    const settings = {
      direction: (options.direction === "vertical" ? "vertical" : "horizontal") as ResizableDirection,
      disabled: options.disabled === true,
      step: stepOf(options.step, 1),
      largeStep: stepOf(options.largeStep, 10),
      locked: shallowEqualArray(locked, state.locked) ? state.locked : locked,
    };
    const signature = signatureOf(panels);
    if (signature === state.signature) return settings;
    // A host that replaces the panel list is describing a new layout: the
    // panels that stay keep their share, and a new one takes its own size.
    const bounds = boundsFor(panels, state.space);
    const ids = panels.map((panel) => panel.id);
    const layout =
      state.ids.length > 0
        ? carriedLayout(state, ids, bounds)
        : seedLayout(options, ids, bounds);
    return { ...settings, signature, bounds, ids, layout };
  },
  api: ({ get, set, options, emit, subscribe, whenKept, onDestroy }) => {
    /** The drag's own facts: they are not rendered, so they live in this closure. */
    let drag: { readonly index: number; readonly base: readonly number[] } | undefined;
    /** A key is down; its change completes when it comes up. */
    let keys: { readonly start: readonly number[]; event?: unknown } | undefined;
    /**
     * The last layout a change asked for. A controlled host passes it back on
     * its next render, which can be after the gesture ends.
     */
    let requested: readonly number[] | undefined;
    /** The size each panel had before it last collapsed, by id. */
    const expanded = new Map<string, number>();
    let stopWaiting: (() => void) | undefined;

    const current = (): readonly number[] => requested ?? get().layout;
    const isDisabled = (): boolean => options().disabled === true;
    const lockedFlags = (): readonly boolean[] => options().locked ?? [];
    const isLocked = (index: number): boolean => isDisabled() || lockedFlags()[index] === true;
    const indexOf = (panel: string | number): number =>
      typeof panel === "number" ? panel : get().ids.indexOf(panel);

    /** Remembers the size of every panel this change collapses, for expanding it again. */
    const remember = (previous: readonly number[], next: readonly number[]): void => {
      const { ids, bounds } = get();
      next.forEach((size, index) => {
        const panel = bounds[index];
        const before = previous[index] ?? 0;
        if (panel === undefined || !isSizeCollapsed(panel, size) || isSizeCollapsed(panel, before)) {
          return;
        }
        const base = drag?.base[index];
        const id = ids[index];
        if (id === undefined) return;
        expanded.set(id, base !== undefined && !isSizeCollapsed(panel, base) ? base : before);
      });
    };

    const request = (
      next: readonly number[],
      reason: ResizableLayoutChangeReason,
      event?: unknown,
    ): boolean => {
      const previous = current();
      if (sameLayout(next, previous)) return false;
      // A new change drops a completion still waiting for its host.
      stopWaiting?.();
      const details = createDetails<ResizableLayoutChangeReason>({ reason, event });
      const before = requested;
      requested = next;
      emit("onLayoutChange", [...next], details);
      if (details.canceled) {
        requested = before;
        return false;
      }
      set({ layout: next });
      emit("onResize", [...next]);
      remember(previous, next);
      return true;
    };

    const finish = (
      start: readonly number[],
      layout: readonly number[],
      reason: ResizableLayoutChangeReason,
      event?: unknown,
    ): void => {
      if (sameLayout(start, layout)) return;
      const { autoSaveId, storage } = options();
      if (autoSaveId !== undefined) saveResizableLayout(autoSaveId, get().ids, layout, storage);
      emit("onLayoutCommit", [...layout], {
        reason,
        ...(event === undefined ? {} : { event }),
        source: resolveSource(event),
      });
    };

    /**
     * Calls back once the host applies its next layout, or after a moment
     * without one, so a change it ignored never completes with a later layout.
     */
    const waitForOwner = (done: () => void): void => {
      stopWaiting?.();
      const before = get().layout;
      const answer = (): void => {
        stopWaiting?.();
        done();
      };
      const unsubscribe = subscribe(() => {
        if (get().layout !== before) answer();
      });
      const timer = setTimeout(answer, OWNER_TIMEOUT);
      stopWaiting = () => {
        unsubscribe();
        clearTimeout(timer);
        stopWaiting = undefined;
      };
    };

    const complete = (
      start: readonly number[],
      reason: ResizableLayoutChangeReason,
      event?: unknown,
    ): void => {
      const layout = current();
      const asked = requested;
      requested = undefined;
      if (options().layout === undefined) {
        finish(start, layout, reason, event);
        return;
      }
      // A controlled group completes with what its host passed back. Until the
      // host has applied the last layout asked for, the completion waits for
      // its next one; a change it ignored completes and saves nothing.
      const applied = get().layout;
      if (asked === undefined || sameLayout(applied, asked)) {
        finish(start, applied, reason, event);
        return;
      }
      waitForOwner(() => finish(start, get().layout, reason, event));
    };

    const commitNow = (
      next: readonly number[],
      reason: ResizableLayoutChangeReason,
      event?: unknown,
    ): boolean => {
      const start = current();
      if (!request(next, reason, event)) return false;
      complete(start, reason, event);
      return true;
    };

    const collapsePanel = (
      index: number,
      reason: ResizableLayoutChangeReason,
      event?: unknown,
      locked: readonly boolean[] = [],
    ): boolean => {
      const { bounds } = get();
      const layout = current();
      const panel = bounds[index];
      const size = layout[index];
      if (panel === undefined || size === undefined) return false;
      if (!panel.collapsible || isSizeCollapsed(panel, size)) return false;
      const next = resizeLayoutPanel(layout, bounds, index, panel.collapsed, 1, locked);
      if (!isSizeCollapsed(panel, next[index] ?? size)) return false;
      return commitNow(next, reason, event);
    };

    const expandPanel = (
      index: number,
      reason: ResizableLayoutChangeReason,
      event?: unknown,
      locked: readonly boolean[] = [],
    ): boolean => {
      const { bounds, ids } = get();
      const layout = current();
      const panel = bounds[index];
      const size = layout[index];
      const id = ids[index];
      if (panel === undefined || size === undefined || !isSizeCollapsed(panel, size)) return false;
      const target = Math.max(
        panel.min,
        (id === undefined ? undefined : expanded.get(id)) ?? panel.initial ?? panel.min,
      );
      const next = resizeLayoutPanel(layout, bounds, index, target, 1, locked);
      if (isSizeCollapsed(panel, next[index] ?? size)) return false;
      return commitNow(next, reason, event);
    };

    const adjust = (index: number, move: number | "min" | "max"): void => {
      if (isLocked(index)) return;
      const { bounds } = get();
      const layout = current();
      const delta =
        typeof move === "number"
          ? move
          : move === "min"
            ? homeMove(layout, bounds, index)
            : endMove(layout, bounds, index);
      commitNow(resizeLayoutAt(layout, bounds, index, delta, 1, lockedFlags()), "imperative");
    };

    const toggleAt = (index: number, event?: unknown): void => {
      const { bounds } = get();
      const target = collapsibleAt(bounds, index);
      if (target === undefined) return;
      const panel = bounds[target];
      const size = current()[target];
      if (panel === undefined || size === undefined) return;
      if (isSizeCollapsed(panel, size)) expandPanel(target, "collapse", event, lockedFlags());
      else collapsePanel(target, "collapse", event, lockedFlags());
    };

    whenKept(() => () => {
      stopWaiting?.();
      stopWaiting = undefined;
    });
    onDestroy(() => {
      stopWaiting?.();
      stopWaiting = undefined;
    });

    return {
      sizes() {
        return [...current()];
      },
      getLayout() {
        return [...current()];
      },
      setLayout(layout, write) {
        const { bounds } = get();
        if (layout.length !== bounds.length) return false;
        return commitNow(fitLayout(layout, bounds), write?.reason ?? "imperative", write?.event);
      },
      adjust,
      resize(panel, size, write) {
        const index = indexOf(panel);
        const target = sizeToPercent(size, get().space);
        const layout = current();
        if (index < 0 || index >= layout.length || target === undefined) return false;
        return commitNow(
          resizeLayoutPanel(layout, get().bounds, index, target),
          write?.reason ?? "imperative",
          write?.event,
        );
      },
      collapse(panel, write) {
        return collapsePanel(indexOf(panel), write?.reason ?? "imperative", write?.event);
      },
      expand(panel, write) {
        return expandPanel(indexOf(panel), write?.reason ?? "imperative", write?.event);
      },
      isCollapsed(panel) {
        const index = indexOf(panel);
        const bounds = get().bounds[index];
        const size = current()[index];
        return bounds !== undefined && size !== undefined && isSizeCollapsed(bounds, size);
      },
      range(index) {
        const { bounds } = get();
        const range = handleRange(current(), bounds, index, lockedFlags());
        return {
          now: roundNumber(range.now, 2),
          min: roundNumber(range.min, 2),
          max: roundNumber(range.max, 2),
        };
      },
      setSpace(space) {
        if (!Number.isFinite(space) || space <= 0 || sameSize(space, get().space)) return;
        const panels = options().panels ?? [];
        set({ space });
        if (!needsSpace(panels)) return;
        // A size in pixels is a different percentage of a different group, so
        // the panels move as the group does, with the `resize` reason.
        const bounds = boundsFor(panels, space);
        const open = openPanels(current(), get().bounds);
        set({ bounds });
        if (drag !== undefined) return;
        request(fitLayout(current(), bounds, open), "resize");
        // No gesture completes this one, so a controlled host that ignores it
        // leaves nothing asked for.
        requested = undefined;
      },
      beginDrag(index) {
        if (drag !== undefined || isLocked(index)) return false;
        const layout = current();
        if (layout.length < 2 || index < 0 || index >= layout.length - 1) return false;
        drag = { index, base: [...layout] };
        set({ dragging: true, dragIndex: index });
        return true;
      },
      dragBy(delta, event) {
        const active = drag;
        if (active === undefined || !Number.isFinite(delta)) return;
        request(
          resizeLayoutAt(active.base, get().bounds, active.index, delta, 0.5, lockedFlags()),
          "drag",
          event,
        );
      },
      endDrag(restore = false, event) {
        const ended = drag;
        if (ended === undefined) return;
        drag = undefined;
        // Bounds that changed since the last move fit as part of the drag, so
        // this write cannot end it a second time.
        request(fitLayout(restore ? ended.base : current(), get().bounds), "drag", event);
        // After the last layout, so whoever hears the drag end reads its result.
        set({ dragging: false, dragIndex: undefined });
        complete(ended.base, "drag", event);
      },
      toggleAt,
      setHover(index) {
        if (get().hoverIndex !== index) set({ hoverIndex: index });
      },
      isLocked,
      keyDown(index, key, shift, rtl, event) {
        if (isLocked(index)) return false;
        if (key === "Enter") {
          toggleAt(index, event);
          return true;
        }
        const { bounds, direction, step, largeStep } = get();
        const layout = current();
        const delta =
          key === "Home"
            ? homeMove(layout, bounds, index)
            : key === "End"
              ? endMove(layout, bounds, index)
              : keyMove(key, { vertical: direction === "vertical", rtl, step, largeStep, shift });
        if (delta === undefined) return false;
        keys ??= { start: [...layout] };
        keys.event = event;
        request(resizeLayoutAt(layout, bounds, index, delta, 1, lockedFlags()), "step-key", event);
        return true;
      },
      commitKeys(event) {
        const held = keys;
        if (held === undefined) return;
        keys = undefined;
        complete(held.start, "step-key", event ?? held.event);
      },
    };
  },
  slots: (_state, options) => {
    const panelCount = (): number => (options.panels ?? []).length;

    return {
      root: {
        tag: "div",
        role: "group",
        bind: bindResizableRoot,
        selects: (current, opts) => [
          current.dragging,
          current.direction,
          current.disabled,
          current.space,
          opts.label,
        ],
        state: (current) => ({
          layout: [...current.layout],
          dragging: current.dragging,
          dragIndex: current.dragIndex,
          state: current.dragging ? "dragging" : "idle",
          direction: current.direction,
          disabled: current.disabled,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "resizable",
          "data-part": "resizable",
          "aria-label":
            options.label === undefined || options.label === "" ? undefined : options.label,
          "data-direction": current.direction,
          "data-state": current.dragging ? "dragging" : "idle",
          "data-dragging": current.dragging ? "" : undefined,
          "data-disabled": current.disabled ? "" : undefined,
          style:
            "display: flex; flex-direction: " +
            (current.direction === "horizontal" ? "row" : "column"),
        }),
      },
      panel: {
        tag: "div",
        when: (_current, _options, address) => (address.index ?? 0) < panelCount(),
        selects: (current, opts, address) => {
          const index = address.index ?? 0;
          return [
            index < (opts.panels ?? []).length,
            current.ids[index],
            current.direction,
            current.bounds[index],
          ];
        },
        state: (current, opts, address) => {
          const index = address.index ?? 0;
          const size = current.layout[index] ?? 0;
          const bounds = current.bounds[index];
          return {
            index,
            size,
            collapsed: bounds !== undefined && isSizeCollapsed(bounds, size),
            collapsible: bounds?.collapsible === true,
            direction: current.direction,
            panel: (opts.panels ?? [])[index],
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          return {
            "data-panel": "",
            "data-slot": "resizable-panel",
            "data-part": "panel",
            "data-direction": current.direction,
            ...(current.ids[index] === undefined ? {} : { id: current.ids[index] }),
          };
        },
        live: (current, opts, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const size = current.layout[index] ?? 0;
          const bounds = current.bounds[index];
          const collapsed = bounds !== undefined && isSizeCollapsed(bounds, size);
          return {
            "data-size": size,
            "data-collapsed": collapsed ? "" : undefined,
            // Nothing shows, so nothing inside it takes focus or is read out.
            inert:
              collapsed &&
              sameSize(size, 0) &&
              (opts.panels ?? [])[index]?.inertWhenCollapsed !== false
                ? ""
                : undefined,
            // The basis is the panel's share of the whole group, and every
            // panel shrinks from it in proportion, so what the handles take
            // comes off each panel by its share and a panel's share of the
            // space the panels have is exactly its size.
            style: "flex: 0 1 " + String(size) + "%; min-width: 0; min-height: 0; overflow: hidden",
          };
        },
        bind: bindResizablePanel,
      },
      handle: {
        tag: "div",
        role: "separator",
        when: (_current, _options, address) => (address.index ?? 0) < panelCount() - 1,
        selects: (current, opts, address) => {
          const index = address.index ?? 0;
          return [
            index < (opts.panels ?? []).length - 1,
            current.direction,
            current.disabled,
            current.locked[index] === true,
            current.dragging && current.dragIndex === index,
          ];
        },
        state: (current, _options, address) => {
          const index = address.index ?? 0;
          return {
            index,
            range: handleRange(current.layout, current.bounds, index, current.locked),
            direction: current.direction,
            disabled: current.disabled || current.locked[index] === true,
            dragging: current.dragging && current.dragIndex === index,
            hovering: current.hoverIndex === index,
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const horizontal = current.direction === "horizontal";
          const disabled = current.disabled || current.locked[index] === true;
          return {
            "data-separator": "",
            "data-slot": "resizable-handle",
            "data-part": "handle",
            "data-index": index,
            "data-direction": current.direction,
            role: "separator",
            // A separator between a left and a right panel is vertical: the
            // orientation names the divider, not the layout.
            "aria-orientation": horizontal ? "vertical" : "horizontal",
            "data-disabled": disabled ? "" : undefined,
            "data-dragging": current.dragging && current.dragIndex === index ? "" : undefined,
            "data-active": current.dragging && current.dragIndex === index ? "" : undefined,
            style:
              "flex: none; touch-action: none; user-select: none; cursor: " +
              (horizontal ? "col-resize" : "row-resize"),
          };
        },
        live: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const range = handleRange(current.layout, current.bounds, index, current.locked);
          const disabled = current.disabled || current.locked[index] === true;
          return {
            // The value is the panel before the separator: the one whose size a
            // move changes first.
            "aria-valuenow": Math.round(range.now),
            "aria-valuemin": Math.round(range.min),
            "aria-valuemax": Math.round(range.max),
            "aria-controls": current.ids[index],
            tabindex: disabled ? undefined : 0,
            "data-hovering": current.hoverIndex === index ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address): Record<string, (event: Event) => void> => {
          const index = address.index ?? 0;
          const api = ctx.api;
          return {
            keydown: (event) => {
              if (event.defaultPrevented) return;
              const stroke = inputKeyStroke(event);
              if (stroke === undefined) return;
              // Alt, Control and Meta with an arrow belong to the browser and
              // the system, like Alt+ArrowLeft going back.
              if (stroke.altKey === true || stroke.ctrlKey === true || stroke.metaKey === true) {
                return;
              }
              const rtl = resizableKeyDirection(event) === "rtl";
              if (api.keyDown(index, stroke.key, stroke.shiftKey === true, rtl, event)) {
                preventInputDefault(event);
              }
            },
            keyup: (event) => {
              api.commitKeys(event);
            },
            focusout: () => {
              api.commitKeys();
            },
            dblclick: (event) => {
              if (event.defaultPrevented || ctx.api.isLocked(index)) return;
              ctx.api.toggleAt(index, event);
            },
          };
        },
        bind: bindResizableHandle,
      },
    };
  },
  agent: {
    actions: {
      adjust: { args: { index: "number", move: "number" } },
    },
  },
});
