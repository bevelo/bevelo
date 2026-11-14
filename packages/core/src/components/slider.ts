// A slider: one thumb over a range. Everything numeric is a pure function and
// everything interactional is a machine, so the component itself is small:
//
//   geometry.ts   rect + pointer -> value, direction-aware  (no DOM, no state)
//   the machine   idle <-> dragging, and the value in its context
//   the view      one root element whose attributes carry the state
//
// Dragging lives in the machine rather than in a flag because "am I dragging"
// changes what a pointermove means, what the element's attributes say, and what
// a pointerup does — three things that must agree.

import { defineComponent, prop } from "../component";

/** Rounds to the step, in the step's own decimal precision, so a 0.1 step
 * never renders 0.30000000000000004. */
export function snap(value: number, min: number, step: number): number {
  if (step <= 0) {
    return value;
  }
  const steps = Math.round((value - min) / step);
  const raw = min + steps * step;
  const decimals = (text: string) => {
    const point = text.indexOf(".");
    return point === -1 ? 0 : text.length - point - 1;
  };
  const factor = 10 ** Math.max(decimals(String(step)), decimals(String(min)));
  return Math.round(raw * factor) / factor;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The value a pointer at `clientX`/`clientY` points at inside `rect`.
 * Vertical sliders read from the bottom; RTL horizontal sliders from the right. */
export function valueFromPointer(
  point: { clientX: number; clientY: number },
  rect: { left: number; top: number; width: number; height: number },
  options: {
    min: number;
    max: number;
    orientation: "horizontal" | "vertical";
    rtl: boolean;
  },
): number {
  const { min, max, orientation, rtl } = options;
  const span = max - min;
  if (orientation === "vertical") {
    if (rect.height <= 0) {
      return min;
    }
    const ratio = 1 - (point.clientY - rect.top) / rect.height;
    return min + clamp(ratio, 0, 1) * span;
  }
  if (rect.width <= 0) {
    return min;
  }
  const ratio = (point.clientX - rect.left) / rect.width;
  return min + clamp(rtl ? 1 - ratio : ratio, 0, 1) * span;
}

export type SliderStates = "idle" | "dragging";

export interface SliderEvents {
  /** Move by whole steps; Home/End go to an edge. */
  step: { steps: number };
  edge: { to: "min" | "max" };
  /** An absolute value from a pointer. */
  set: { value: number };
  dragStart: undefined;
  dragEnd: undefined;
}

export interface SliderContext {
  value: number;
}

const PAGE = 10;

export const slider = defineComponent({
  name: "slider",
  props: {
    min: prop.number(0),
    max: prop.number(100),
    step: prop.number(1),
    /** Starting value; controlled use is the host's job through `update`. */
    defaultValue: prop.number(0),
    disabled: prop.boolean(false),
    orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
  },
  setup({ props, machine }) {
    let root: HTMLElement | undefined;

    const settleValue = (value: number): number => {
      const p = props.peek();
      return clamp(snap(value, p.min, p.step), p.min, p.max);
    };

    const m = machine<SliderStates, SliderContext, SliderEvents>({
      initial: "idle",
      create: () => ({ value: settleValue(props.peek().defaultValue) }),
      states: {
        idle: {
          on: {
            step: {
              guard: () => !props.peek().disabled,
              to: "idle",
              assign: (context, event) => ({
                value: settleValue(context.value + event.steps * props.peek().step),
              }),
            },
            edge: {
              guard: () => !props.peek().disabled,
              to: "idle",
              assign: (_context, event) => ({
                value: event.to === "min" ? props.peek().min : props.peek().max,
              }),
            },
            set: {
              guard: () => !props.peek().disabled,
              to: "idle",
              assign: (_context, event) => ({ value: settleValue(event.value) }),
            },
            dragStart: {
              guard: () => !props.peek().disabled,
              to: "dragging",
            },
          },
        },
        dragging: {
          on: {
            set: {
              to: "dragging",
              assign: (_context, event) => ({ value: settleValue(event.value) }),
            },
            dragEnd: { to: "idle" },
          },
        },
      },
    });

    const percent = (value: number): number => {
      const p = props.peek();
      const span = p.max - p.min;
      return span === 0 ? 0 : Math.round(((value - p.min) / span) * 10000) / 100;
    };

    const moveTo = (event: PointerEvent) => {
      if (!root) {
        return;
      }
      const p = props.peek();
      m.send("set", {
        value: valueFromPointer(event, root.getBoundingClientRect(), {
          min: p.min,
          max: p.max,
          orientation: p.orientation,
          rtl: root.matches(":dir(rtl)"),
        }),
      });
    };

    return {
      api: {
        get value() {
          return m.context().value;
        },
        setValue(value: number) {
          m.send("set", { value });
        },
      },
      mount(element) {
        root = element;
        return () => {
          root = undefined;
        };
      },
      view() {
        const p = props();
        const value = m.context().value;
        const dragging = m.state() === "dragging";
        return {
          tag: "div",
          attrs: {
            role: "slider",
            "aria-valuemin": p.min,
            "aria-valuemax": p.max,
            "aria-valuenow": value,
            "aria-orientation": p.orientation,
            "aria-disabled": p.disabled ? "true" : undefined,
            tabindex: p.disabled ? undefined : 0,
            "data-state": dragging ? "dragging" : "idle",
            "data-orientation": p.orientation,
            "data-disabled": p.disabled ? "" : undefined,
            "data-value": value,
            "data-percent": percent(value),
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              const vertical = props.peek().orientation === "vertical";
              const rtl = root?.matches(":dir(rtl)") ?? false;
              // Horizontal arrows follow the reading direction; vertical ones
              // never do.
              const increase = vertical
                ? "ArrowUp"
                : rtl
                  ? "ArrowLeft"
                  : "ArrowRight";
              const decrease = vertical
                ? "ArrowDown"
                : rtl
                  ? "ArrowRight"
                  : "ArrowLeft";
              let handled = true;
              if (event.key === increase) {
                m.send("step", { steps: 1 });
              } else if (event.key === decrease) {
                m.send("step", { steps: -1 });
              } else if (event.key === "PageUp") {
                m.send("step", { steps: PAGE });
              } else if (event.key === "PageDown") {
                m.send("step", { steps: -PAGE });
              } else if (event.key === "Home") {
                m.send("edge", { to: "min" });
              } else if (event.key === "End") {
                m.send("edge", { to: "max" });
              } else {
                handled = false;
              }
              if (handled) {
                event.preventDefault();
              }
            },
            pointerdown: (event) => {
              if (!(event instanceof PointerEvent) || props.peek().disabled) {
                return;
              }
              event.preventDefault();
              root?.focus();
              m.send("dragStart", undefined);
              moveTo(event);
              root?.setPointerCapture?.(event.pointerId);
            },
            pointermove: (event) => {
              if (!(event instanceof PointerEvent) || m.state() !== "dragging") {
                return;
              }
              moveTo(event);
            },
            pointerup: (event) => {
              if (!(event instanceof PointerEvent)) {
                return;
              }
              if (m.state() === "dragging") {
                moveTo(event);
                m.send("dragEnd", undefined);
                root?.releasePointerCapture?.(event.pointerId);
              }
            },
          },
        };
      },
    };
  },
});
