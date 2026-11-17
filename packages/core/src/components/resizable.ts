// A resizable panel group: one separator between each adjacent pair, dragged
// with a pointer or moved with the keys.
//
// The state is a list of percentages that always sums to 100, and every edit is
// a transfer between one adjacent pair. That is what keeps the total constant:
// a separator cannot change the group's size, only how the two panels around it
// divide what they already have. A per-panel pixel size would need a resize
// observer to stay correct; a pair transfer is correct by construction.
//
// Two decisions worth naming:
//
// 1. Sizes are a signal, not machine context. Only the gesture has states
//    (idle | dragging); the numbers are data that a prop change also has to be
//    able to replace. Rejected: keeping the numbers in the machine and mirroring
//    them, which is a second source of truth for the host's own layout.
// 2. onResize fires once per gesture, not once per pointer frame. A host that
//    persists the layout would otherwise write on every move; a drag that ends
//    where it started reports nothing at all.
// 3. Limits are honoured by redistributing, never by leaving a gap. A panel that
//    is clamped hands the residual to the panels that still have room, and the
//    separator's ARIA range is the interval the pair can actually reach. Host
//    limits that cannot add up to 100 (two panels capped at 40%, say) describe no
//    layout at all, so they are not applied and the host's shares stand: a frozen
//    separator is a smaller lie than an empty 20% of the group.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { resizeRect } from "../foundation/direct-manipulation";
import { clampNumber, roundNumber } from "../foundation/number";
import type { Child } from "../render";

/** One panel of the group. Sizes are percentages of the group's length. */
export interface ResizablePanel {
  readonly id: string;
  /** Smallest size, in percent. Defaults to 0. */
  readonly min?: number;
  /** Largest size, in percent. Defaults to 100. */
  readonly max?: number;
  /** Starting size, in percent. Relative values are normalised to a 100 total. */
  readonly defaultSize: number;
}

/** The axis panels are laid out along. */
export type ResizableDirection = "horizontal" | "vertical";

/** The gesture the machine remembers, all in the group's own coordinates. */
interface DragState {
  readonly index: number;
  readonly pointerId: number;
  /** Pointer coordinate at the press, in the direction's units. */
  readonly pointer: number;
  /** Length of the group along the direction, in pixels. */
  readonly extent: number;
  /** The sizes the drag started from; every move is measured from here. */
  readonly origin: readonly number[];
}

interface ResizableContext {
  readonly drag: DragState | undefined;
}

/** A relative move, in percent, or a jump to one of the pair's edges. */
type AdjustEvent =
  | { readonly index: number; readonly delta: number }
  | { readonly index: number; readonly to: "min" | "max" };

interface ResizableEvents {
  start: DragState;
  move: { readonly pointer: number };
  end: undefined;
  cancel: undefined;
  adjust: AdjustEvent;
}

type ResizableStates = "idle" | "dragging";

interface Limits {
  readonly min: number;
  readonly max: number;
}

/**
 * A broken percentage is zero. A NaN in a flex basis collapses the group with
 * no clue where, so this is the group’s reading of bad host data, not shared
 * maths (foundation/number’s clampNumber handles the bounds).
 */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Hundredths of a percent: the unit percentages are kept in. */
const HUNDREDTHS = 100;

/** A whole group, in hundredths of a percent. */
const TOTAL = 100 * HUNDREDTHS;

/**
 * A pair is a box with one axis: the panel before the separator, whose east
 * edge is the separator. The second axis is a unit an east grip never touches,
 * which is what makes it inert rather than invented.
 */
const PAIR_UNIT = 1;

function limitsOf(panel: ResizablePanel | undefined): Limits {
  if (panel === undefined) return { min: 0, max: 100 };
  // The clamp is foundation/number’s, so a host cap of 130 and a negative
  // minimum are read the same way here as in every other numeric widget.
  const max = clampNumber(finite(panel.max ?? 100), 0, 100);
  // A min above the max is data corruption, not a layout; the max wins so the
  // pair maths has an interval to work with.
  const min = clampNumber(finite(panel.min ?? 0), 0, max);
  return { min, max };
}

/** The same limits as whole hundredths, the unit the seeding arithmetic uses. */
function limitsInHundredths(panel: ResizablePanel | undefined): Limits {
  const limits = limitsOf(panel);
  return { min: Math.round(limits.min * HUNDREDTHS), max: Math.round(limits.max * HUNDREDTHS) };
}

/**
 * The sizes a group starts with, as shares of their sum: a host can pass [1, 2]
 * and get [33.33, 66.67]. Worked in hundredths so the shares add up to exactly
 * 100% rather than to 99.99 or 100.01.
 */
function sharesOf(panels: readonly ResizablePanel[]): number[] {
  const count = panels.length;
  if (count === 0) return [];
  const raw = panels.map((panel) => Math.max(0, finite(panel.defaultSize)));
  const total = raw.reduce((sum, value) => sum + value, 0);
  const exact = raw.map((value) => (total > 0 ? (value / total) * TOTAL : TOTAL / count));
  const shares = exact.map((value) => Math.floor(value));
  let leftover = TOTAL - shares.reduce((sum, value) => sum + value, 0);
  // Largest remainder takes the hundredths the flooring dropped, so the error
  // lands on the panels that lost the most.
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

/**
 * Hands the distance between a layout's total and the group's total to the
 * panels that still have room, in order, and reports whether the whole residual
 * could be placed. A false return means the host's limits cannot describe this
 * group with a full 100% between them.
 */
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
 * The sizes a group starts with.
 *
 * Clamping a share to a panel's limits moves the total away from 100, so the
 * residual is redistributed across the panels that still have room. When nobody
 * has room the limits are inconsistent with the group itself (their maxima
 * cannot add up to the group's length), and applying them would leave a visible
 * hole: the host's shares stand instead.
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
 * The interval the panel before a separator may take, keeping the pair’s total.
 *
 * This is the model, not the maths, which is why it survives: two panels’
 * limits and their total become one box’s floor and ceiling. The clamping is
 * foundation/direct-manipulation’s resizeRect — and deriving the interval from
 * it would be circular, since resizeRect takes exactly these limits as input.
 */
function pairLimits(
  origin: readonly number[],
  index: number,
  panels: readonly ResizablePanel[],
): { readonly low: number; readonly high: number; readonly current: number } | undefined {
  const left = origin[index];
  const right = origin[index + 1];
  const leftPanel = panels[index];
  const rightPanel = panels[index + 1];
  if (
    left === undefined ||
    right === undefined ||
    leftPanel === undefined ||
    rightPanel === undefined
  ) {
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

/**
 * The interval a separator can actually reach, in percent.
 *
 * Movement is bounded by the pair, not by one panel: the panel before the
 * separator can grow only as far as its own max and its neighbour's min allow,
 * and shrink only as far as its own min and the neighbour's max allow. Reporting
 * a single panel's min/max would advertise values the separator cannot produce.
 * When the pair's limits do not intersect at all nothing is reachable, so the
 * range collapses onto the current value — which also keeps aria-valuenow inside
 * its own range.
 */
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

/**
 * Moves the panel before a separator to `target`, clamped by both panels'
 * limits, and gives the change to its neighbour so the pair's total is
 * unchanged.
 *
 * Pure in percent: the caller has turned pixels into percent before calling,
 * because only the DOM knows the group's length (see the drag effect below).
 */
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
  // The clamp is resizeRect’s: the pair is a box resized from its east edge, so
  // only the edge under the pointer moves and the total cannot drift — the
  // anchored-edge rule, not a second copy of it. A pair whose limits do not
  // intersect is the one case it cannot answer (no split satisfies both panels),
  // and there the current split stands.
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
  // Two decimals is the unit published (aria-valuenow, the flex basis): the
  // number module rounds exactly where a 0.01 grid step writes 49.980000000000004.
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

const resizableProps = {
  /** Axis the panels are laid out along. */
  direction: prop.choice(["horizontal", "vertical"], "horizontal"),
  /** The panels, in render order. At least two makes separators meaningful. */
  panels: prop.list<ResizablePanel>([]),
  /** Refuses drags and key moves; the separators leave the tab path. */
  disabled: prop.boolean(false),
  /** Accessible name of the group. */
  label: prop.text(""),
  /** Reports the sizes, in percent, after a gesture commits. */
  onResize: prop.fn<(sizes: number[]) => void>(),
  /** One entry per panel, by index: the panel's content. */
  children: prop.list<Child>([]),
};

export const resizable = defineComponent({
  name: "resizable",
  props: resizableProps,
  setup({ props, scope, machine, signal }) {
    let root: HTMLElement | undefined;
    /** The sizes before the current drag, kept for the single report at its end. */
    let dragOrigin: readonly number[] | undefined;

    const sizes = signal<number[]>(initialSizes(props.peek().panels));
    let signature = signatureOf(props.peek().panels);

    // A host that replaces the panel list is describing a new layout; keeping
    // the old percentages would map them onto ids that no longer exist.
    scope.effect(() => {
      const panels = props().panels;
      const next = signatureOf(panels);
      if (next === signature) return;
      signature = next;
      sizes.set(initialSizes(panels));
    });

    const report = (next: readonly number[]): void => {
      props.peek().onResize?.([...next]);
    };

    const adjust = (event: AdjustEvent): void => {
      const panels = props.peek().panels;
      const current = sizes.peek();
      const limits = pairLimits(current, event.index, panels);
      if (limits === undefined) return;
      const target =
        "delta" in event
          ? limits.current + event.delta
          : event.to === "min"
            ? limits.low
            : limits.high;
      const next = resizePair(current, event.index, target, panels);
      if (sameNumbers(current, next)) return;
      sizes.set(next);
      report(next);
    };

    const m = machine<ResizableStates, ResizableContext, ResizableEvents>({
      initial: "idle",
      create: () => ({ drag: undefined }),
      states: {
        idle: {
          on: {
            start: {
              // Without a measurable group there is no way to turn pixels into
              // percent, and the press would silently do nothing on every move;
              // refusing the transition says so once.
              guard: (_context, event) =>
                !props.peek().disabled && event.extent > 0 && event.origin.length > 1,
              to: "dragging",
              assign: (_context, event) => ({ drag: { ...event } }),
            },
            adjust: {
              guard: () => !props.peek().disabled,
              to: "idle",
              effect: (_context, event) => {
                adjust(event);
              },
            },
          },
        },
        dragging: {
          on: {
            move: {
              to: "dragging",
              effect: (context, event) => {
                const drag = context.drag;
                if (drag === undefined || drag.extent <= 0) return;
                const panels = props.peek().panels;
                const base = drag.origin[drag.index];
                if (base === undefined) return;
                // Pixels become percent here and nowhere else: `extent` is the
                // group's measured length, the one fact only the DOM has.
                const delta = ((finite(event.pointer) - drag.pointer) / drag.extent) * 100;
                sizes.set(resizePair(drag.origin, drag.index, base + delta, panels));
              },
            },
            // Pointer cancel keeps the size the last move produced: the layout
            // on screen is already the new one, so reverting would be a second
            // visible change nobody asked for.
            end: { to: "idle", assign: () => ({ drag: undefined }) },
            cancel: { to: "idle", assign: () => ({ drag: undefined }) },
          },
        },
      },
    });

    const extentOf = (): number => {
      if (root === undefined) return 0;
      return props.peek().direction === "horizontal"
        ? Math.max(0, finite(root.clientWidth))
        : Math.max(0, finite(root.clientHeight));
    };

    const coordinateOf = (event: PointerEvent): number =>
      props.peek().direction === "horizontal" ? event.clientX : event.clientY;

    const onSeparatorPointerDown = (event: Event, index: number): void => {
      if (!(event instanceof PointerEvent) || props.peek().disabled) return;
      if (!m.machine.matches("idle")) return;
      event.preventDefault();
      const separator = event.currentTarget;
      if (separator instanceof HTMLElement) separator.focus();
      const extent = extentOf();
      const origin = [...sizes.peek()];
      if (extent <= 0 || origin.length < 2) return;
      dragOrigin = origin;
      m.send("start", {
        index,
        pointerId: event.pointerId,
        pointer: coordinateOf(event),
        extent,
        origin,
      });
      if (m.machine.matches("dragging") && separator instanceof Element) {
        try {
          separator.setPointerCapture?.(event.pointerId);
        } catch {
          // A synthetic event has no active pointer to capture.
        }
      }
    };

    const onPointerMove = (event: Event): void => {
      if (!(event instanceof PointerEvent)) return;
      if (!m.machine.matches("dragging")) return;
      event.preventDefault();
      m.send("move", { pointer: coordinateOf(event) });
    };

    const finishDrag = (event: Event, type: "end" | "cancel"): void => {
      if (!(event instanceof PointerEvent)) return;
      const drag = m.context().drag;
      if (drag === undefined) return;
      const origin = dragOrigin;
      m.send(type, undefined);
      dragOrigin = undefined;
      const target = event.target;
      if (target instanceof Element) {
        try {
          target.releasePointerCapture?.(drag.pointerId);
        } catch {
          // Nothing captured this pointer; releasing is already the desired state.
        }
      }
      const current = sizes.peek();
      if (origin !== undefined && !sameNumbers(origin, current)) report(current);
    };

    const onSeparatorKeyDown = (event: Event, index: number): void => {
      if (!(event instanceof KeyboardEvent) || props.peek().disabled) return;
      if (!m.machine.matches("idle")) return;
      const horizontal = props.peek().direction === "horizontal";
      const forward = horizontal ? "ArrowRight" : "ArrowDown";
      const backward = horizontal ? "ArrowLeft" : "ArrowUp";
      const step = event.shiftKey ? 1 : 10;
      let handled = true;
      if (event.key === forward) {
        m.send("adjust", { index, delta: step });
      } else if (event.key === backward) {
        m.send("adjust", { index, delta: -step });
      } else if (event.key === "Home") {
        m.send("adjust", { index, to: "min" });
      } else if (event.key === "End") {
        m.send("adjust", { index, to: "max" });
      } else {
        handled = false;
      }
      if (handled) event.preventDefault();
    };

    return {
      api: {
        /** The sizes as rendered, in percent, summing to 100. */
        sizes(): number[] {
          return [...sizes.peek()];
        },
      },
      mount(element: HTMLElement) {
        root = element;
        return () => {
          root = undefined;
        };
      },
      view() {
        const p = props();
        const current = sizes();
        const dragging = m.state() === "dragging";
        const drag = m.context().drag;
        const horizontal = p.direction === "horizontal";

        const panelDescription = (panel: ResizablePanel, index: number): Child => {
          const content = p.children[index];
          return {
            tag: "div",
            key: "panel:" + panel.id,
            attrs: {
              "data-panel": "",
              "data-slot": "resizable-panel",
              "data-part": "panel",
              "data-id": panel.id,
              "data-index": index,
              "data-size": current[index] ?? 0,
              // Percent shares on the flex basis, with the min sizes zeroed so
              // the browser never refuses the share the host asked for.
              style:
                "flex: 0 0 " +
                (current[index] ?? 0) +
                "%; min-width: 0; min-height: 0; overflow: hidden",
            },
            children: content === undefined ? [] : [content],
          };
        };

        const separatorDescription = (index: number): Child => {
          const range = separatorRange(current, index, p.panels);
          return {
            tag: "div",
            key: "separator:" + index,
            attrs: {
              "data-separator": "",
              "data-slot": "resizable-handle",
              "data-part": "handle",
              "data-index": index,
              role: "separator",
              // A separator between left and right panels is vertical: the
              // orientation names the divider, not the layout.
              "aria-orientation": horizontal ? "vertical" : "horizontal",
              // The value is the panel before the separator: the one whose size
              // a move changes first.
              "aria-valuenow": range.now,
              "aria-valuemin": range.min,
              "aria-valuemax": range.max,
              tabindex: p.disabled ? undefined : 0,
              "data-active": drag !== undefined && drag.index === index ? "" : undefined,
              "data-disabled": p.disabled ? "" : undefined,
              style:
                "flex: 0 0 auto; touch-action: none; cursor: " +
                (horizontal ? "col-resize" : "row-resize"),
            },
            on: {
              pointerdown: (event) => {
                onSeparatorPointerDown(event, index);
              },
              keydown: (event) => {
                onSeparatorKeyDown(event, index);
              },
            },
          };
        };

        const children: Child[] = [];
        p.panels.forEach((panel, index) => {
          if (index > 0) children.push(separatorDescription(index - 1));
          children.push(panelDescription(panel, index));
        });

        return {
          tag: "div",
          attrs: {
            role: "group",
            "data-slot": "resizable",
            "data-part": "resizable",
            "aria-label": p.label === "" ? undefined : p.label,
            "data-direction": p.direction,
            "data-state": dragging ? "dragging" : "idle",
            "data-disabled": p.disabled ? "" : undefined,
            style: horizontal
              ? "display: flex; flex-direction: row; width: 100%"
              : "display: flex; flex-direction: column; height: 100%",
          },
          on: {
            pointermove: onPointerMove,
            pointerup: (event) => {
              finishDrag(event, "end");
            },
            pointercancel: (event) => {
              finishDrag(event, "cancel");
            },
          },
          children,
        };
      },
    };
  },
});
