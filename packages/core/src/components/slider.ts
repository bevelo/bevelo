// A slider: one thumb over a range. Everything numeric is a pure function and
// everything interactional is a machine, so the component itself is small:
//
//   geometry.ts   rect + pointer -> value, direction-aware  (no DOM, no state)
//   the machine   idle <-> dragging, and the value in its context
//   the view      one root element whose attributes carry the state, plus the
//                 three decorative elements the stylesheet paints
//
// Dragging lives in the machine rather than in a flag because "am I dragging"
// changes what a pointermove means, what the element's attributes say, and what
// a pointerup does — three things that must agree.

// A slider is a value, not only a gesture, so it offers both forms: `value`
// (controlled) and `defaultValue` (uncontrolled), with every settled change
// reported through `onChange`. While `value` is present it wins over the
// machine's copy and a gesture reports the next value without writing it, so the
// host is the only thing that can move the thumb. `label`/`labelledBy` name the
// role=slider element, which cannot satisfy its accessible-name requirement
// without one of them.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { formValueCarrier } from "../foundation/forms";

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
  /** An absolute value from a pointer, a key or the api. */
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
    /** The host's value. A present value makes the slider controlled. */
    value: prop.data<number>(),
    /** Starting value when the host does not control it. */
    defaultValue: prop.number(0),
    disabled: prop.boolean(false),
    /** Keeps the thumb focusable and announced but refuses every value change. */
    readOnly: prop.boolean(false),
    /** Marks the slider invalid for stylesheets and assistive technology. */
    invalid: prop.boolean(false),
    orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
    /** Accessible name for the thumb; becomes aria-label. */
    label: prop.text(""),
    /** Id of the host element that names the thumb; becomes aria-labelledby. */
    labelledBy: prop.text(""),
    /** Form field name; when present a hidden input submits the value. */
    name: prop.text(""),
    /** Reports every settled value; the host owns what follows while controlled. */
    onChange: prop.fn<(value: number) => void>().aliasedAs("onValueChange"),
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
            set: {
              guard: () => !props.peek().disabled,
              to: "idle",
              assign: (_context, event) => ({ value: settleValue(event.value) }),
              // The uncontrolled path reports here: a controlled slider never
              // sends this event, so a change is announced exactly once.
              effect: (context) => props.peek().onChange?.(context.value),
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
              effect: (context) => props.peek().onChange?.(context.value),
            },
            dragEnd: { to: "idle" },
          },
        },
      },
    });

    /** What the slider shows: the host's value when controlled, else the
     * machine's copy. Clamped, so an out-of-range controlled value still
     * renders inside the track. */
    const currentValue = (): number => {
      const p = props.peek();
      return settleValue(p.value ?? m.context.peek().value);
    };

    /** The one place a gesture's result goes. An uncontrolled slider writes the
     * machine (whose transition reports); a controlled one only reports, so the
     * host decides whether the thumb moves at all. */
    const settleTo = (next: number): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      if (p.value === undefined) {
        m.send("set", { value: next });
        return;
      }
      p.onChange?.(settleValue(next));
    };

    const stepBy = (steps: number): void => {
      settleTo(currentValue() + steps * props.peek().step);
    };

    const goToEdge = (to: "min" | "max"): void => {
      settleTo(to === "min" ? props.peek().min : props.peek().max);
    };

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
      settleTo(
        valueFromPointer(event, root.getBoundingClientRect(), {
          min: p.min,
          max: p.max,
          orientation: p.orientation,
          rtl: root.matches(":dir(rtl)"),
        }),
      );
    };

    // Parts: track, fill and thumb, as real children. They are painted by
    // base.css and carry no role — aria-hidden keeps a screen reader out of
    // them, since the root's role=slider and aria-value* already say everything
    // there is to say. Each painted part repeats data-percent because attr()
    // reads the element it is written on, not an ancestor, and the fill's width
    // and the thumb's offset both come from that single number. The root keeps
    // no marker: it is the component itself.
    return {
      api: {
        /** The value in effect, controlled prop included. */
        get value() {
          return currentValue();
        },
        setValue(value: number) {
          settleTo(value);
        },
      },
      mount(element) {
        root = element;
        return () => {
          root = undefined;
        };
      },
      agent: {
        state: () => String(currentValue()),
        restore(value) {
          const next = Number(value);
          if (!Number.isFinite(next)) {
            return false;
          }
          settleTo(next);
          return true;
        },
      },
      view() {
        const p = props();
        // Read both sources even when the prop decides: an uncontrolled drag
        // must re-render, and a controlled change must too.
        const contextValue = m.context().value;
        const value = settleValue(p.value ?? contextValue);
        const share = percent(value);
        const dragging = m.state() === "dragging";
        const carrier = formValueCarrier({
          name: p.name,
          type: "hidden",
          value: String(value),
          disabled: p.disabled,
          slot: "slider-input",
        });
        return {
          tag: "div",
          attrs: {
            role: "slider",
            "data-slot": "slider",
            "aria-valuemin": p.min,
            "aria-valuemax": p.max,
            "aria-valuenow": value,
            "aria-orientation": p.orientation,
            "aria-label": p.label === "" ? undefined : p.label,
            "aria-labelledby": p.labelledBy === "" ? undefined : p.labelledBy,
            "aria-disabled": p.disabled ? "true" : undefined,
            "aria-readonly": p.readOnly ? "true" : undefined,
            "aria-invalid": p.invalid ? "true" : undefined,
            tabindex: p.disabled ? undefined : 0,
            "data-state": dragging ? "dragging" : "idle",
            "data-orientation": p.orientation,
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-value": value,
            "data-percent": share,
          },
          children: [
            {
              tag: "span",
              attrs: { "data-part": "track", "data-slot": "slider-track", "aria-hidden": "true" },
              children: [
                {
                  tag: "span",
                  attrs: {
                    "data-part": "fill",
                    "data-slot": "slider-indicator",
                    "aria-hidden": "true",
                    "data-percent": share,
                  },
                },
              ],
            },
            {
              tag: "span",
              attrs: {
                "data-part": "thumb",
                "data-slot": "slider-thumb",
                "aria-hidden": "true",
                "data-percent": share,
              },
            },
            ...(carrier === null
              ? []
              : [{ tag: "input", attrs: { ...carrier, "data-part": "input" } }]),
          ],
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
                stepBy(1);
              } else if (event.key === decrease) {
                stepBy(-1);
              } else if (event.key === "PageUp") {
                stepBy(PAGE);
              } else if (event.key === "PageDown") {
                stepBy(-PAGE);
              } else if (event.key === "Home") {
                goToEdge("min");
              } else if (event.key === "End") {
                goToEdge("max");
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
