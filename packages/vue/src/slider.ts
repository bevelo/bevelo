// The Vue adapter for `Slider`: a group around one thumb, or several for a
// range. Each thumb holds the native range input that takes focus; the
// primitive and core's bindings own the value, the keys and the drag. Vue
// renders the control, the track, the fill, one thumb per value and the
// hidden form input. The `thumb` slot fills each thumb from its state.
//
// @stable — follows semver.

import { defineComponent, inject } from "vue";
import type { PrimitiveSliderApi } from "@bevelo/core/primitives/slider";
import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { fieldKey } from "./field-context";

const schema = vueOptions(sliderPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const Slider = defineComponent({
  name: "Slider",
  inheritAttrs: false,
  props: {
    ...schema.props,
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    step: { type: Number, required: false },
    largeStep: { type: Number, required: false },
    minStepsBetweenThumbs: { type: Number, required: false },
    value: { type: [Number, Array], required: false },
    modelValue: { type: [Number, Array], required: false },
    defaultValue: { type: [Number, Array], required: false },
    disabled: { type: Boolean, required: false },
    readOnly: { type: Boolean, required: false },
    invalid: { type: Boolean, required: false },
    required: { type: Boolean, required: false },
    orientation: { type: String, required: false },
    label: { type: String, required: false },
    labelledBy: { type: String, required: false },
    name: { type: String, required: false },
    form: { type: String, required: false },
    locale: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const field = inject(fieldKey, null);
    const handle = usePrimitive(
      sliderPrimitive,
      schema.bind(props, () => (field === null ? {} : { inputId: field.api.controlId() })),
    );
    const kernel = handle.api as PrimitiveSliderApi;
    const thumbInputId = (thumb: number): string => {
      const inputId = handle.instance.options().inputId;
      return thumb === 0 && inputId !== undefined && inputId !== ""
        ? inputId
        : `${handle.instance.get().baseId}-thumb-${String(thumb)}`;
    };
    expose({
      api: Object.assign(Object.create(kernel) as object, {
        focus: (thumb = 0) => document.getElementById(thumbInputId(thumb))?.focus(),
      }),
    });

    return () => {
      void handle.revision.value;
      const value = kernel.value;
      const count = Array.isArray(value) ? Math.max(1, value.length) : 1;
      const thumbs = Array.from({ length: count }, (_, index) => {
        const input = renderPart(handle, "thumb-input", { key: `input-${String(index)}` }, undefined, index);
        const content = slots.thumb?.(handle.part("thumb", index)?.state ?? {});
        return renderPart(handle, "thumb", { key: `thumb-${String(index)}` }, [content, input], index);
      });
      const fill = renderPart(handle, "fill", { key: "fill" });
      const track = renderPart(handle, "track", { key: "track" }, [fill, ...thumbs]);
      const control = renderPart(handle, "control", { key: "control" }, [track]);
      const input = renderPart(handle, "input", { key: "input" });
      const host: Record<string, unknown> = {};
      for (const [key, attr] of Object.entries(attrs)) {
        host[key] = attr;
      }
      return renderPart(handle, "root", host, [control, input]);
    };
  },
});

/** Props for `Slider`. */
export type SliderProps = InstanceType<typeof Slider>["$props"];
