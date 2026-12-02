// A resizable panel group on the headless kernel.
//
// The model is the legacy component's, ported rather than re-invented: the
// sizes are percentages that always sum to 100, every edit is a transfer
// between one adjacent pair, and a gesture reports once when it ends. The
// per-panel seeding, the pair limits, the residual redistribution and the
// separator's ARIA range live in this module as pure functions because
// ./components/resizable keeps them private; the foundation maths they call
// (resizeRect, clampNumber, roundNumber) is imported, so a group and the
// legacy view cannot disagree about an edge.
//
// The kernel has no element, so the pointer maths reads the element an event
// happened on: the nearest `[data-part="resizable"]` is the group whose length
// turns pixels into percent, and the nearest `[data-part="handle"]` is the
// separator that starts the drag. That is the same rule primitives/slider
// follows, and it means the primitive works under any adapter that puts the
// part's attributes on the host's element.
//
// Parts:
//
//   root     role=group; the flex row/column and the pointer stream of a drag.
//   panel    one per entry, addressed by index; its flex basis is the size.
//   handle   one per gap, addressed by index; a `role=separator` window
//            splitter with the pair's reachable range and the key handlers.
//
// `data-part="resizable"` on the root is load-bearing: the pointer listeners
// find the group through it. It is the attribute the legacy view already
// wrote, so a host stylesheet keeps working.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  bindResizableRoot,
  resizableMeasureGroupProbe,
  resizablePrepareDragProbe,
  resizableReleaseDragProbe,
} from "../bindings/media-range-behavior";
import { inputKeyStroke, inputPointer, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { resizeRect } from "../foundation/direct-manipulation";
import { clampNumber, roundNumber } from "../foundation/number";
import type { ResizableDirection, ResizablePanel } from "./resizable-logic";

export type PrimitiveResizableOptions = {
  /** Axis the panels are laid out along. */
  direction?: ResizableDirection;
  /** The panels, in render order. At least two makes separators meaningful. */
  panels?: readonly ResizablePanel[];
  /** Refuses drags and key moves; the separators leave the tab path. */
  disabled?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /** Reports the sizes, in percent, after a gesture commits. */
  onResize?: (sizes: number[]) => void;
  /** Adapter-owned measurement of the group an input belongs to. */
  measureGroup?: (input: unknown, direction: ResizableDirection) => number;
  /** Adapter-owned drag preparation: focus and capture the pressed separator. */
  prepareDrag?: (input: unknown) => boolean;
  /** Adapter-owned release of the capture a drag took. */
  releaseDrag?: (input: unknown) => void;
};

export type PrimitiveResizableState = {
  /** The sizes as rendered, in percent, summing to 100. */
  sizes: readonly number[];
  dragging: boolean;
  /** Which separator owns the gesture; undefined while idle. */
  dragIndex: number | undefined;
  disabled: boolean;
  direction: ResizableDirection;
  /** The panel-list signature the sizes were seeded from (sync uses it). */
  signature: string;
};

export type PrimitiveResizableApi = {
  /** The sizes as rendered, in percent, summing to 100. */
  sizes(): number[];
  /** Moves the pair around a separator by a delta, or to one of its edges. */
  adjust(index: number, move: number | "min" | "max"): void;
  /** Starts a drag; false when there is no layout to measure or it is refused. */
  beginDrag(index: number, pointer: number, extent: number): boolean;
  /** Feeds a pointer position to the drag; true while the drag is live. */
  moveDrag(pointer: number): boolean;
  /** Ends the drag and reports the committed sizes when they changed. */
  endDrag(): void;
  /** The interval a separator can reach, in percent. */
  range(index: number): { readonly now: number; readonly min: number; readonly max: number };
};

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

type Limits = { readonly min: number; readonly max: number };

/** Hundredths of a percent: the unit percentages are kept in. */
const HUNDREDTHS = 100;
/** A whole group, in hundredths of a percent. */
const TOTAL = 100 * HUNDREDTHS;
/** The second axis of a pair; an east grip never touches it. */
const PAIR_UNIT = 1;

/** A broken percentage is zero; a NaN flex basis collapses the group. */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function limitsOf(panel: ResizablePanel | undefined): Limits {
  if (panel === undefined) return { min: 0, max: 100 };
  const max = clampNumber(finite(panel.max ?? 100), 0, 100);
  // A min above the max is data corruption, not a layout; the max wins so the
  // pair maths has an interval to work with.
  const min = clampNumber(finite(panel.min ?? 0), 0, max);
  return { min, max };
}

function limitsInHundredths(panel: ResizablePanel | undefined): Limits {
  const limits = limitsOf(panel);
  return { min: Math.round(limits.min * HUNDREDTHS), max: Math.round(limits.max * HUNDREDTHS) };
}

/**
 * The sizes a group starts with, as shares of their sum: [1, 2] becomes
 * [33.33, 66.67]. Worked in hundredths so the shares add up to exactly 100.
 */
function sharesOf(panels: readonly ResizablePanel[]): number[] {
  const count = panels.length;
  if (count === 0) return [];
  const raw = panels.map((panel) => Math.max(0, finite(panel.defaultSize)));
  const total = raw.reduce((sum, value) => sum + value, 0);
  const exact = raw.map((value) => (total > 0 ? (value / total) * TOTAL : TOTAL / count));
  const shares = exact.map((value) => Math.floor(value));
  let leftover = TOTAL - shares.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const entry of order) {
    if (leftover <= 0) return shares;
    shares[entry.index] = (shares[entry.index] ?? 0) + 1;
    leftover -= 1;
  }
  return shares;
}

/** Hands a layout's distance from 100 to the panels that still have room. */
function fillResidual(sizes: number[], panels: readonly ResizablePanel[]): boolean {
  let residual = TOTAL - sizes.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < sizes.length && residual !== 0; index += 1) {
    const limits = limitsInHundredths(panels[index]);
    const current = sizes[index] ?? 0;
    const room =
      residual > 0 ? Math.max(0, limits.max - current) : Math.max(0, current - limits.min);
    if (room === 0) continue;
    const step = residual > 0 ? Math.min(room, residual) : Math.max(-room, residual);
    sizes[index] = current + step;
    residual -= step;
  }
  return residual === 0;
}

/**
 * The sizes a group starts with. Clamping a share moves the total away from
 * 100, so the residual is redistributed across the panels that still have
 * room; when nobody has room the limits cannot describe the group and the
 * host's shares stand rather than leaving a visible hole.
 */
function initialSizes(panels: readonly ResizablePanel[]): number[] {
  if (panels.length === 0) return [];
  const shares = sharesOf(panels);
  const clamped = shares.map((value, index) => {
    const limits = limitsInHundredths(panels[index]);
    return clampNumber(value, limits.min, limits.max);
  });
  const complete = fillResidual(clamped, panels);
  const sizes = complete ? clamped : shares;
  return sizes.map((value) => value / HUNDREDTHS);
}

/**
 * The interval the panel before a separator may take, keeping the pair's total.
 * Movement is bounded by the pair, not by one panel: the panel before the
 * separator can grow only as far as its own max and its neighbour's min allow.
 */
function pairLimits(
  sizes: readonly number[],
  index: number,
  panels: readonly ResizablePanel[],
): { readonly low: number; readonly high: number; readonly current: number } | undefined {
  const left = sizes[index];
  const right = sizes[index + 1];
  const leftPanel = panels[index];
  const rightPanel = panels[index + 1];
  if (left === undefined || right === undefined || leftPanel === undefined || rightPanel === undefined) {
    return undefined;
  }
  const leftLimits = limitsOf(leftPanel);
  const rightLimits = limitsOf(rightPanel);
  const pair = left + right;
  return {
    low: Math.max(leftLimits.min, pair - rightLimits.max),
    high: Math.min(leftLimits.max, pair - rightLimits.min),
    current: left,
  };
}

/** The interval a separator can actually reach, in percent. */
function separatorRange(
  sizes: readonly number[],
  index: number,
  panels: readonly ResizablePanel[],
): { readonly now: number; readonly min: number; readonly max: number } {
  const now = roundNumber(sizes[index] ?? 0, 2);
  const limits = pairLimits(sizes, index, panels);
  if (limits === undefined || limits.low > limits.high) {
    return { now, min: now, max: now };
  }
  return {
    now,
    min: roundNumber(Math.min(limits.low, now), 2),
    max: roundNumber(Math.max(limits.high, now), 2),
  };
}

/** Moves the panel before a separator to `target`, giving the change to its neighbour. */
function resizePair(
  origin: readonly number[],
  index: number,
  target: number,
  panels: readonly ResizablePanel[],
): number[] {
  const limits = pairLimits(origin, index, panels);
  if (limits === undefined) return [...origin];
  const left = origin[index] ?? 0;
  const right = origin[index + 1] ?? 0;
  const nextLeft =
    limits.low > limits.high
      ? left
      : resizeRect(
          { x: 0, y: 0, width: left, height: PAIR_UNIT },
          "e",
          { x: target - left, y: 0 },
          {
            min: { width: limits.low, height: 0 },
            max: { width: limits.high, height: PAIR_UNIT },
          },
        ).width;
  const next = [...origin];
  const rounded = roundNumber(nextLeft, 2);
  next[index] = rounded;
  next[index + 1] = roundNumber(left + right - rounded, 2);
  return next;
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => Math.abs(value - (b[index] ?? Number.NaN)) < 0.005);
}

/** Changes when the host's panel list changes, so the layout can be re-seeded. */
function signatureOf(panels: readonly ResizablePanel[]): string {
  return panels
    .map((panel) => [panel.id, panel.defaultSize, panel.min ?? "", panel.max ?? ""].join(":"))
    .join("|");
}

export const resizablePrimitive = definePrimitive<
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
  },
  options: {
    direction: "string",
    panels: "list",
    disabled: "boolean",
    label: "string",
    onResize: "callback",
    measureGroup: "callback",
    prepareDrag: "callback",
    releaseDrag: "callback",
  },
  state: (options) => {
    const panels = options.panels ?? [];
    return {
      sizes: initialSizes(panels),
      dragging: false,
      dragIndex: undefined,
      disabled: options.disabled === true,
      direction: options.direction === "vertical" ? "vertical" : "horizontal",
      signature: signatureOf(panels),
    };
  },
  sync: (options, state) => {
    const panels = options.panels ?? [];
    const signature = signatureOf(panels);
    const direction: ResizableDirection = options.direction === "vertical" ? "vertical" : "horizontal";
    const disabled = options.disabled === true;
    // A host that replaces the panel list is describing a new layout; keeping
    // the old percentages would map them onto ids that no longer exist.
    if (signature !== state.signature) {
      return { signature, sizes: initialSizes(panels), direction, disabled };
    }
    return { direction, disabled };
  },
  api: ({ get, set, options, emit }) => {
    /**
     * The gesture's own facts. They live in this closure because they are not
     * rendered: the state only carries whether a drag is live and which
     * separator owns it.
     */
    let drag:
      | {
          readonly index: number;
          readonly pointer: number;
          readonly extent: number;
          readonly origin: readonly number[];
        }
      | undefined;

    const adjust = (index: number, move: number | "min" | "max"): void => {
      if (options().disabled === true) return;
      const panels = options().panels ?? [];
      const current = get().sizes;
      const limits = pairLimits(current, index, panels);
      if (limits === undefined) return;
      const target =
        typeof move === "number"
          ? limits.current + move
          : move === "min"
            ? limits.low
            : limits.high;
      const next = resizePair(current, index, target, panels);
      if (sameNumbers(current, next)) return;
      set({ sizes: next });
      emit("onResize", [...next]);
    };

    return {
      sizes() {
        return [...get().sizes];
      },
      adjust,
      beginDrag(index, pointer, extent) {
        if (options().disabled === true) return false;
        if (get().dragging) return false;
        const origin = [...get().sizes];
        // Without a measurable group there is no way to turn pixels into
        // percent, and the press would silently do nothing on every move.
        if (extent <= 0 || origin.length < 2) return false;
        drag = { index, pointer, extent, origin };
        set({ dragging: true, dragIndex: index });
        return true;
      },
      moveDrag(pointer) {
        const active = drag;
        if (active === undefined) return false;
        if (active.extent <= 0) return false;
        const base = active.origin[active.index];
        if (base === undefined) return false;
        const panels = options().panels ?? [];
        // Pixels become percent here and nowhere else: `extent` is the group's
        // measured length, the one fact only the layout has.
        const delta = ((finite(pointer) - active.pointer) / active.extent) * 100;
        const next = resizePair(active.origin, active.index, base + delta, panels);
        if (!sameNumbers(get().sizes, next)) {
          set({ sizes: next });
        }
        return true;
      },
      endDrag() {
        const active = drag;
        if (active === undefined) return;
        drag = undefined;
        set({ dragging: false, dragIndex: undefined });
        const current = get().sizes;
        // A drag that ends where it started reports nothing at all.
        if (!sameNumbers(active.origin, current)) {
          emit("onResize", [...current]);
        }
      },
      range(index) {
        return separatorRange(get().sizes, index, options().panels ?? []);
      },
    };
  },
  slots: (_state, options) => {
    const direction = (): ResizableDirection =>
      options.direction === "vertical" ? "vertical" : "horizontal";
    const panels = (): readonly ResizablePanel[] => options.panels ?? [];

    return {
      root: {
        tag: "div",
        role: "group",
        bind: bindResizableRoot,
        selects: (current, opts) => [
          current.dragging,
          current.direction,
          current.disabled,
          opts.label,
        ],
        state: (current) => ({
          sizes: [...current.sizes],
          dragging: current.dragging,
          dragIndex: current.dragIndex,
          state: current.dragging ? "dragging" : "idle",
          direction: current.direction,
          disabled: current.disabled,
        }),
        attrs: (current): Record<string, AttrValue> => {
          const horizontal = current.direction === "horizontal";
          return {
            role: "group",
            "data-slot": "resizable",
            "data-part": "resizable",
            "aria-label": options.label === undefined || options.label === "" ? undefined : options.label,
            "data-direction": current.direction,
            "data-state": current.dragging ? "dragging" : "idle",
            "data-disabled": current.disabled ? "" : undefined,
            style: horizontal
              ? "display: flex; flex-direction: row; width: 100%"
              : "display: flex; flex-direction: column; height: 100%",
          };
        },
        on: (_current, currentOptions, ctx): Record<string, (event: unknown) => void> => ({
          pointermove: (event) => {
            const point = inputPointer(event);
            if (point === undefined) return;
            const coordinate = direction() === "horizontal" ? point.clientX : point.clientY;
            if (!ctx.api.moveDrag(coordinate)) return;
            preventInputDefault(event);
          },
          pointerup: (event) => {
            ctx.api.endDrag();
            resizableReleaseDragProbe(currentOptions, event);
          },
          pointercancel: (event) => {
            ctx.api.endDrag();
            resizableReleaseDragProbe(currentOptions, event);
          },
        }),
      },
      panel: {
        tag: "div",
        when: (_current, _options, address) => (address.index ?? 0) < panels().length,
        selects: (current, opts, address) => {
          const index = address.index ?? 0;
          return [
            index < (opts.panels ?? []).length,
            current.sizes[index],
            opts.panels?.[index]?.id,
          ];
        },
        state: (current, _options, address) => ({
          index: address.index ?? 0,
          size: current.sizes[address.index ?? 0] ?? 0,
          panel: panels()[address.index ?? 0],
        }),
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const panel = panels()[index];
          const size = current.sizes[index] ?? 0;
          return {
            "data-panel": "",
            "data-slot": "resizable-panel",
            "data-part": "panel",
            "data-id": panel?.id,
            "data-index": index,
            "data-size": size,
            style:
              "flex: 0 0 " +
              String(size) +
              "%; min-width: 0; min-height: 0; overflow: hidden",
          };
        },
      },
      handle: {
        tag: "div",
        role: "separator",
        when: (_current, _options, address) => (address.index ?? 0) < panels().length - 1,
        selects: (current, opts, address) => {
          const index = address.index ?? 0;
          return [
            index < (opts.panels ?? []).length - 1,
            current.sizes[index],
            current.sizes[index + 1],
            current.direction,
            current.disabled,
            current.dragging && current.dragIndex === index,
          ];
        },
        state: (current, _options, address) => ({
          index: address.index ?? 0,
          range: separatorRange(current.sizes, address.index ?? 0, panels()),
          dragging: current.dragging && current.dragIndex === address.index,
        }),
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const range = separatorRange(current.sizes, index, panels());
          const horizontal = current.direction === "horizontal";
          return {
            "data-separator": "",
            "data-slot": "resizable-handle",
            "data-part": "handle",
            "data-index": index,
            role: "separator",
            // A separator between left and right panels is vertical: the
            // orientation names the divider, not the layout.
            "aria-orientation": horizontal ? "vertical" : "horizontal",
            // The value is the panel before the separator: the one whose size a
            // move changes first.
            "aria-valuenow": range.now,
            "aria-valuemin": range.min,
            "aria-valuemax": range.max,
            tabindex: current.disabled ? undefined : 0,
            "data-active": current.dragging && current.dragIndex === index ? "" : undefined,
            "data-dragging": current.dragging && current.dragIndex === index ? "" : undefined,
            "data-disabled": current.disabled ? "" : undefined,
            style:
              "flex: 0 0 auto; touch-action: none; cursor: " +
              (horizontal ? "col-resize" : "row-resize"),
          };
        },
        on: (_current, currentOptions, ctx, address): Record<string, (event: unknown) => void> => {
          const index = address.index ?? 0;
          return {
            pointerdown: (event) => {
              if (currentOptions.disabled === true) return;
              const point = inputPointer(event);
              if (point === undefined) return;
              if (!resizablePrepareDragProbe(currentOptions, event)) return;
              const extent = resizableMeasureGroupProbe(currentOptions, event, direction());
              const coordinate = direction() === "horizontal" ? point.clientX : point.clientY;
              if (!ctx.api.beginDrag(index, coordinate, extent)) return;
              preventInputDefault(event);
            },
            keydown: (event) => {
              if (options.disabled === true) return;
              const stroke = inputKeyStroke(event);
              if (stroke === undefined) return;
              const horizontal = direction() === "horizontal";
              const forward = horizontal ? "ArrowRight" : "ArrowDown";
              const backward = horizontal ? "ArrowLeft" : "ArrowUp";
              const step = stroke.shiftKey ? 1 : 10;
              if (stroke.key === forward) {
                ctx.api.adjust(index, step);
              } else if (stroke.key === backward) {
                ctx.api.adjust(index, -step);
              } else if (stroke.key === "Home") {
                ctx.api.adjust(index, "min");
              } else if (stroke.key === "End") {
                ctx.api.adjust(index, "max");
              } else {
                return;
              }
              preventInputDefault(event);
            },
          };
        },
      },
    };
  },
});

