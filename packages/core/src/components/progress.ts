// A progress bar: one value over a range, or no value at all.
//
// "Indeterminate" is not a value: when no value is given there is nothing to
// announce, so aria-valuenow and the styling hooks disappear rather than
// defaulting to zero. Zero is a value and must render as one.

import { defineComponent, prop } from "../component";

function numberOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** The share of the range a value covers, 0..100, rounded to two decimals. */
export function progressPercent(value: number, min: number, max: number): number {
  if (max <= min) {
    return 0;
  }
  const ratio = (value - min) / (max - min);
  const clamped = Math.min(1, Math.max(0, ratio));
  return Math.round(clamped * 10000) / 100;
}

/** Clamps a value into the range; a zero or negative span collapses to min. */
export function progressClamp(value: number, min: number, max: number): number {
  if (max <= min) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

export const progress = defineComponent({
  name: "progress",
  props: {
    /** The current value; omit for an indeterminate bar. */
    value: prop.data<number>(),
    min: prop.number(0),
    max: prop.number(100),
    /** Accessible name. */
    label: prop.text("Progress"),
    /** Human-readable value, preferred by assistive technology over the number. */
    valueText: prop.text(""),
    /** Whether the value is shown as text next to the bar. */
    showValue: prop.boolean(false),
  },
  setup({ props }) {
    const read = () => {
      const p = props();
      const min = numberOr(p.min, 0);
      // A host that passes max below min gets an empty range rather than
      // negative numbers in ARIA; the bar renders at one edge, not inverted.
      const max = Math.max(min, numberOr(p.max, 100));
      const raw = p.value;
      const known = raw !== undefined && Number.isFinite(raw) ? raw : undefined;
      const clamped = known === undefined ? undefined : progressClamp(known, min, max);
      const percent =
        clamped === undefined ? undefined : progressPercent(clamped, min, max);
      return { p, min, max, clamped, percent };
    };

    return {
      api: {
        get value(): number | undefined {
          return read().clamped;
        },
      },
      view() {
        const { p, min, max, clamped, percent } = read();
        const indeterminate = clamped === undefined;
        const shown = p.valueText !== "" ? p.valueText : `${Math.round(percent ?? 0)}%`;

        return {
          tag: "div",
          attrs: {
            role: "progressbar",
            "aria-valuemin": min,
            "aria-valuemax": max,
            // Deliberately absent while indeterminate: a made-up number would
            // announce progress that does not exist.
            "aria-valuenow": clamped,
            "aria-valuetext": p.valueText === "" ? undefined : p.valueText,
            "aria-label": p.label === "" ? undefined : p.label,
            "data-indeterminate": indeterminate ? "" : undefined,
            "data-value": clamped,
            "data-percent": percent,
          },
          children:
            p.showValue && !indeterminate
              ? [
                  {
                    tag: "span",
                    attrs: { "data-part": "value", "aria-hidden": "true" },
                    children: [shown],
                  },
                ]
              : [],
        };
      },
    };
  },
});
