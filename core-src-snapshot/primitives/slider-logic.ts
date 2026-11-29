// The pure logic of the `slider` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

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

