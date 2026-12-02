// The Vue adapter for `Progress`: the primitive owns the
// range, the clamp and the ARIA; Vue owns the elements. The composition is the
// React one's: label, then track with the bar inside it, then the readout.
//
// With default slot content the root renders only that content, and the
// `ProgressLabel`, `ProgressTrack`, `ProgressIndicator` and `ProgressValue`
// parts inside it place the pieces.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { PropType } from "vue";
import { gaugeValueText, progressPrimitive } from "@bevelo/core";
import type { GaugeValueFormat, GaugeValueLabelDetails } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { createGaugeParts, provideGauge } from "./gauge-parts";
import type { GaugePartState } from "./gauge-parts";

const schema = vueOptions(progressPrimitive);

export const Progress = defineComponent({
  name: "Progress",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: Number, required: false },
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    label: { type: String, required: false },
    valueText: { type: String, required: false },
    /** Number formatting options or a formatter for the default value text. */
    format: { type: [Object, Function] as PropType<GaugeValueFormat>, required: false },
    /** Locale for `format`'s number formatting. */
    locale: { type: String, required: false },
    /** The accessible and displayed value text, from the value and its details. */
    getValueLabel: {
      type: Function as PropType<(value: number, details: GaugeValueLabelDetails) => string>,
      required: false,
    },
    showValue: { type: Boolean, required: false },
    showLabel: { type: Boolean, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const valueText = (): string | undefined =>
      gaugeValueText(props.value, {
        min: props.min,
        max: props.max,
        valueText: props.valueText,
        format: props.format,
        locale: props.locale,
        getValueLabel: props.getValueLabel,
      });
    const handle = usePrimitive(progressPrimitive, schema.bind(props, () => ({ valueText: valueText() })));
    const partState = (): GaugePartState => {
      const state = handle.state as { min: number; max: number; percent: number | undefined; shown: string };
      const value = props.value;
      return {
        value,
        min: state.min,
        max: state.max,
        percent: state.percent,
        text: state.shown,
        status: value === undefined ? "indeterminate" : value >= state.max ? "complete" : "progress",
      };
    };
    provideGauge({ handle, state: partState });
    return () => {
      if (slots.default !== undefined) {
        return renderPart(handle, "root", { ...attrs }, slots.default());
      }
      const state = handle.state as { label?: string; shown?: string };
      const bar = renderPart(handle, "bar", { key: "bar" });
      const track = renderPart(handle, "track", { key: "track" }, [bar].filter(Boolean));
      return renderPart(handle, "root", { ...attrs }, [
        renderPart(handle, "label", { key: "label" }, state.label ?? "Progress"),
        track,
        renderPart(handle, "value", { key: "value" }, state.shown ?? ""),
      ]);
    };
  },
});

/** Props for `Progress`. */
export type ProgressProps = InstanceType<typeof Progress>["$props"];

/** What `ProgressValue`'s and `ProgressIndicator`'s scoped slots receive. */
export type ProgressPartState = GaugePartState;

const parts = createGaugeParts("Progress");

/** The visible name inside a `Progress` with slot content; the primitive keeps it aria-hidden. */
export const ProgressLabel = parts.Label;
/** The track inside a `Progress` with slot content. */
export const ProgressTrack = parts.Track;
/** The bar, sized from the value's share. */
export const ProgressIndicator = parts.Indicator;
/** The readout: the value text, or the scoped slot's rendering of the part state. */
export const ProgressValue = parts.Value;
