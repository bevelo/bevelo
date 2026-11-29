// A progress bar, as a primitive: one value over a range, or no value at all.
//
// "Indeterminate" is not a value: when no value is given there is nothing to
// announce, so aria-valuenow, data-value and data-percent disappear rather than
// defaulting to zero. Zero is a value and must render as one.
//
// The share and the clamp come from ../foundation/gauge, the same functions
// components/progress.ts uses, so the primitive and the legacy view cannot
// report different numbers for the same range.
//
// Parts: label (optional, visible name), track, bar (data-percent for the
// stylesheet), value (optional, the human-readable readout). Track and bar are
// decorative paint with no role of their own.
//
// @experimental — the primitive shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { gaugeClamp, gaugePercent } from "../foundation/gauge";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveProgressOptions = {
  /** The current value; omit for an indeterminate bar. */
  value?: number;
  min?: number;
  max?: number;
  /** Accessible name. */
  label?: string;
  /** Human-readable value, preferred by assistive technology over the number. */
  valueText?: string;
  /** Whether the value is shown as text next to the bar. */
  showValue?: boolean;
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean;
};

export type PrimitiveProgressState = {
  min: number;
  max: number;
  /** The clamped value; undefined while indeterminate. */
  value: number | undefined;
  /** The share of the range; undefined while indeterminate. */
  percent: number | undefined;
  indeterminate: boolean;
  label: string;
  valueText: string;
  showValue: boolean;
  showLabel: boolean;
  /** The text the `value` part shows. */
  shown: string;
};

export type PrimitiveProgressApi = {
  /** The clamped value, or undefined while indeterminate. */
  readonly value: number | undefined;
};

function numberOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function derive(options: PrimitiveProgressOptions): PrimitiveProgressState {
  const min = numberOr(options.min, 0);
  // A host that passes max below min gets an empty range rather than negative
  // numbers in ARIA; the bar renders at one edge, not inverted.
  const max = Math.max(min, numberOr(options.max, 100));
  const raw = options.value;
  const known = raw !== undefined && Number.isFinite(raw) ? raw : undefined;
  const value = known === undefined ? undefined : gaugeClamp(known, min, max);
  const percent = value === undefined ? undefined : gaugePercent(value, min, max);
  const valueText = options.valueText ?? "";
  return {
    min,
    max,
    value,
    percent,
    indeterminate: value === undefined,
    label: options.label ?? "Progress",
    valueText,
    showValue: options.showValue === true,
    showLabel: options.showLabel === true,
    shown: valueText !== "" ? valueText : `${Math.round(percent ?? 0)}%`,
  };
}

export const progressPrimitive = definePrimitive<
  PrimitiveProgressOptions,
  PrimitiveProgressState,
  PrimitiveProgressApi
>({
  name: "progress",
  defaults: {
    min: 0,
    max: 100,
    label: "Progress",
    valueText: "",
    showValue: false,
    showLabel: false,
  },
  options: {
    value: "number",
    min: "number",
    max: "number",
    label: "string",
    valueText: "string",
    showValue: "boolean",
    showLabel: "boolean",
  },
  state: derive,
  sync: derive,
  api: ({ get }) => ({
    get value() {
      return get().value;
    },
  }),
  slots: () => ({
    root: {
      tag: "div",
      role: "progressbar",
      attrs: (current) => {
        const attrs: Record<string, AttrValue> = {
          role: "progressbar",
          "data-slot": "progress",
          "aria-valuemin": current.min,
          "aria-valuemax": current.max,
          // Deliberately absent while indeterminate: a made-up number would
          // announce progress that does not exist.
          "aria-valuenow": current.value,
          "aria-valuetext": current.valueText === "" ? undefined : current.valueText,
          "aria-label": current.label === "" ? undefined : current.label,
          "data-indeterminate": current.indeterminate ? "" : undefined,
          "data-value": current.value,
          "data-percent": current.percent,
        };
        return attrs;
      },
    },
    label: {
      tag: "span",
      when: (current) => current.showLabel && current.label !== "",
      attrs: () => ({
        "data-part": "label",
        "data-slot": "progress-label",
        // The name is already on the root as aria-label; the visible copy is
        // kept out of the accessibility tree instead of announced twice.
        "aria-hidden": "true",
      }),
    },
    track: {
      tag: "span",
      attrs: () => ({
        "data-part": "track",
        "data-slot": "progress-track",
        "aria-hidden": "true",
      }),
    },
    bar: {
      tag: "span",
      attrs: (current) => ({
        "data-part": "bar",
        "data-slot": "progress-indicator",
        "aria-hidden": "true",
        // Indeterminate is a bar without this number: base.css then animates it
        // with a fixed width instead.
        "data-percent": current.percent,
      }),
    },
    value: {
      tag: "span",
      when: (current) => current.showValue && !current.indeterminate,
      attrs: () => ({
        "data-part": "value",
        "data-slot": "progress-value",
        "aria-hidden": "true",
      }),
    },
  }),
});
