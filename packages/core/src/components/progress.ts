// A progress bar: one value over a range, or no value at all.
//
// "Indeterminate" is not a value: when no value is given there is nothing to
// announce, so aria-valuenow and the styling hooks disappear rather than
// defaulting to zero. Zero is a value and must render as one.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { gaugeClamp, gaugePercent } from "../foundation/gauge";
import type { Child } from "../render";

// The gauge maths lives in the foundation (../foundation/gauge), so a progress
// bar, a meter and a host all report the same share and the same clamp. These
// two names stay importable from here because this component already exported
// them.
function numberOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** The share of the range a value covers, 0..100, rounded to two decimals. */
export function progressPercent(value: number, min: number, max: number): number {
  return gaugePercent(value, min, max);
}

/** Clamps a value into the range; a zero or negative span collapses to min. */
export function progressClamp(value: number, min: number, max: number): number {
  return gaugeClamp(value, min, max);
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
    /** Whether the accessible name is also rendered as visible text. */
    showLabel: prop.boolean(false),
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
      // Parts: track, bar and value, as real children. The track and the bar are
      // decorative paint with no role of their own (aria-hidden), and the bar
      // repeats data-percent because attr() reads the element it is written on.
      // Indeterminate is a bar without that number: base.css then animates it
      // with a fixed width instead. The root keeps no marker — it is the
      // component itself.
      view() {
        const { p, min, max, clamped, percent } = read();
        const indeterminate = clamped === undefined;
        const shown = p.valueText !== "" ? p.valueText : `${Math.round(percent ?? 0)}%`;
        const children: Child[] = [];
        if (p.showLabel && p.label !== "") {
          // The name is already on the root as aria-label; painting it again is
          // for the eye only, so the visible copy is kept out of the
          // accessibility tree instead of being announced twice.
          children.push({
            tag: "span",
            attrs: {
              "data-part": "label",
              "data-slot": "progress-label",
              "aria-hidden": "true",
            },
            children: [p.label],
          });
        }
        children.push(
          {
            tag: "span",
            attrs: { "data-part": "track", "data-slot": "progress-track", "aria-hidden": "true" },
            children: [
              {
                tag: "span",
                attrs: {
                  "data-part": "bar",
                  "data-slot": "progress-indicator",
                  "aria-hidden": "true",
                  "data-percent": percent,
                },
              },
            ],
          },
        );
        if (p.showValue && !indeterminate) {
          children.push({
            tag: "span",
            attrs: { "data-part": "value", "data-slot": "progress-value", "aria-hidden": "true" },
            children: [shown],
          });
        }

        return {
          tag: "div",
          attrs: {
            role: "progressbar",
            "data-slot": "progress",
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
          children,
        };
      },
    };
  },
});