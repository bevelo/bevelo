// The Vue adapter for `Meter`: the primitive owns the
// range and the low/high/optimum semantics; Vue owns the elements. Same
// composition as Progress minus the readout.
//
// With default slot content the root renders only that content, and the
// `MeterLabel`, `MeterTrack`, `MeterIndicator` and `MeterValue` parts inside it
// place the pieces.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { PropType } from "vue";
import { gaugeValueText, meterPrimitive } from "@bevelo/core";
import type { GaugeValueFormat, GaugeValueLabelDetails } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { createGaugeParts, provideGauge } from "./gauge-parts";
import type { GaugePartState } from "./gauge-parts";

const schema = vueOptions(meterPrimitive);

export const Meter = defineComponent({
  name: "Meter",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: Number, required: false },
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    low: { type: Number, required: false },
    high: { type: Number, required: false },
    optimum: { type: Number, required: false },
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
    showLabel: { type: Boolean, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const valueText = (): string | undefined =>
      gaugeValueText(props.value ?? props.min ?? 0, {
        min: props.min,
        max: props.max,
        valueText: props.valueText,
        format: props.format,
        locale: props.locale,
        getValueLabel: props.getValueLabel,
      });
    const handle = usePrimitive(meterPrimitive, schema.bind(props, () => ({ valueText: valueText() })));
    const partState = (): GaugePartState => {
      const state = handle.state as { min: number; max: number; percent: number; valueText: string };
      return {
        value: props.value ?? state.min,
        min: state.min,
        max: state.max,
        percent: state.percent,
        text: state.valueText !== "" ? state.valueText : `${Math.round(state.percent)}%`,
      };
    };
    provideGauge({ handle, state: partState });
    return () => {
      if (slots.default !== undefined) {
        return renderPart(handle, "root", { ...attrs }, slots.default());
      }
      const state = handle.state as { label?: string };
      const bar = renderPart(handle, "bar", { key: "bar" });
      const track = renderPart(handle, "track", { key: "track" }, [bar].filter(Boolean));
      return renderPart(handle, "root", { ...attrs }, [
        renderPart(handle, "label", { key: "label" }, state.label ?? "Meter"),
        track,
      ]);
    };
  },
});

/** Props for `Meter`. */
export type MeterProps = InstanceType<typeof Meter>["$props"];

/** What `MeterValue`'s and `MeterIndicator`'s scoped slots receive. */
export type MeterPartState = GaugePartState;

const parts = createGaugeParts("Meter");

/** The visible name inside a `Meter` with slot content; the primitive keeps it aria-hidden. */
export const MeterLabel = parts.Label;
/** The track inside a `Meter` with slot content. */
export const MeterTrack = parts.Track;
/** The bar, sized from the value's share. */
export const MeterIndicator = parts.Indicator;
/** The readout: the value text, or the scoped slot's rendering of the part state. */
export const MeterValue = parts.Value;
