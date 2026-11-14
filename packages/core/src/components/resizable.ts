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

import { defineComponent, prop } from "../component";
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Percentages are kept at two decimals: a pixel at a 1000px group. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function limitsOf(panel: ResizablePanel | undefined): Limits {
  if (panel === undefined) return { min: 0, max: 100 };
  const max = clamp(finite(panel.max ?? 100), 0, 100);
  // A min above the max is data corruption, not a layout; the max wins so the
  // pair maths has an interval to work with.
  const min = clamp(finite(panel.min ?? 0), 0, max);
  return { min, max };
}

/**
 * The sizes a group starts with: each defaultSize as a share of their sum, so a
 * host can pass [1, 2] and get [33.33, 66.67]. Clamping to each panel's limits
 * can break the 100 total, so whatever is left over is credited to the last
 * panel that can take it.
 */
function initialSizes(panels: readonly ResizablePanel[]): number[] {
  if (panels.length === 0) return [];
  const raw = panels.map((panel) => Math.max(0, finite(panel.defaultSize)));
  const total = raw.reduce((sum, value) => sum + value, 0);
  const shares = raw.map((value) => (total > 0 ? (value / total) * 100 : 100 / panels.length));
  const sizes = shares.map((share, index) =>
    round2(clamp(share, limitsOf(panels[index]).min, limitsOf(panels[index]).max)),
  );
  for (let index = sizes.length - 1; index >= 0; index -= 1) {
    const current = sizes[index];
    if (current === undefined) continue;
    const residual = round2(100 - sizes.reduce((sum, value) => sum + value, 0));
    if (residual === 0) return sizes;
    const limits = limitsOf(panels[index]);
    const adjusted = round2(clamp(current + residual, limits.min, limits.max));
    sizes[index] = adjusted;
  }
  return sizes;
}

/** The interval the panel before a separator may take, keeping the pair's total. */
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
 * Moves the panel before a separator to `target`, clamped by both panels'
 * limits, and gives the change to its neighbour so the pair's total is
 * unchanged.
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
  // A pair whose limits do not intersect cannot be split any other way: keep
  // the size it has instead of silently violating one of the two limits.
  const nextLeft = limits.low > limits.high ? limits.current : clamp(target, limits.low, limits.high);
  const next = [...origin];
  const rounded = round2(nextLeft);
  next[index] = rounded;
  next[index + 1] = round2(left + right - rounded);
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
          const limits = limitsOf(p.panels[index]);
          return {
            tag: "div",
            key: "separator:" + index,
            attrs: {
              "data-separator": "",
              "data-index": index,
              role: "separator",
              // A separator between left and right panels is vertical: the
              // orientation names the divider, not the layout.
              "aria-orientation": horizontal ? "vertical" : "horizontal",
              // The value is the panel before the separator: the one whose size
              // a move changes first.
              "aria-valuenow": round2(current[index] ?? 0),
              "aria-valuemin": limits.min,
              "aria-valuemax": limits.max,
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
