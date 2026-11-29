// The Vue adapter for `Slider` on the headless path: the primitive owns the
// value machine; the core binding owns the pointer geometry; Vue owns the
// track, thumb and the hidden form carrier.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { sliderPrimitive } from "@ui-kit/core/primitives/slider";
import type { PrimitiveSliderApi } from "@ui-kit/core/primitives/slider";
import { bindSlider } from "@ui-kit/core/bindings/slider";
import { usePrimitive, renderPart } from "./headless";

export const Slider = defineComponent({
  name: "Slider",
  inheritAttrs: false,
  props: {
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    step: { type: Number, required: false },
    value: { type: [Number, Array], required: false },
    defaultValue: { type: [Number, Array], required: false },
    disabled: { type: Boolean, required: false },
    readOnly: { type: Boolean, required: false },
    invalid: { type: Boolean, required: false },
    orientation: { type: String, required: false },
    label: { type: String, required: false },
    labelledBy: { type: String, required: false },
    name: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(sliderPrimitive, () => ({
      min: props.min,
      max: props.max,
      step: props.step,
      value: props.value,
      defaultValue: props.defaultValue,
      disabled: props.disabled,
      readOnly: props.readOnly,
      invalid: props.invalid,
      orientation: props.orientation,
      label: props.label,
      labelledBy: props.labelledBy,
      name: props.name,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));

    let release: (() => void) | null = null;
    const attach = (node: unknown): void => {
      release?.();
      release = null;
      if (node instanceof HTMLElement) {
        release = bindSlider(node, handle.api as unknown as PrimitiveSliderApi) as unknown as () => void;
      }
    };

    return () => {
      void handle.revision.value;
      const fill = renderPart(handle as never, "fill", { key: "fill" });
      const track = renderPart(handle as never, "track", { key: "track" }, [fill]);
      const thumb = renderPart(handle as never, "thumb", { key: "thumb" });
      const input = renderPart(handle as never, "input", { key: "input" });
      const host: Record<string, unknown> = {
        ref: (node: unknown) => {
          attach(node);
        },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [track, thumb, input] as never);
    };
  },
});

/** Props for `Slider`. */
export type SliderProps = InstanceType<typeof Slider>["$props"];
