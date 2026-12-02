// The Vue adapter for `Slider`: the primitive owns the
// value machine; the core binding owns the pointer geometry; Vue owns the
// track, thumb and the hidden form carrier.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import type { PrimitiveSliderApi } from "@bevelo/core/primitives/slider";
import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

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
    value: { type: [Number, Array], required: false },
    defaultValue: { type: [Number, Array], required: false },
    disabled: { type: Boolean, required: false },
    readOnly: { type: Boolean, required: false },
    invalid: { type: Boolean, required: false },
    orientation: { type: String, required: false },
    label: { type: String, required: false },
    labelledBy: { type: String, required: false },
    name: { type: String, required: false },
    /** The id of a form elsewhere in the page that the hidden carrier joins. */
    form: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(sliderPrimitive, schema.bind(props));
    const control = ref<HTMLElement | null>(null);
    expose({
      api: {
        ...(handle.api as PrimitiveSliderApi),
        get value() {
          return (handle.api as PrimitiveSliderApi).value;
        },
        get dragging() {
          return (handle.api as PrimitiveSliderApi).dragging;
        },
        getValue: () => (handle.instance.get() as { value: number }).value,
        focus: () => control.value?.focus(),
      },
    });

    return () => {
      void handle.revision.value;
      const fill = renderPart(handle, "fill", { key: "fill" });
      const track = renderPart(handle, "track", { key: "track" }, [fill]);
      const thumb = renderPart(handle, "thumb", { key: "thumb" }, slots.thumb?.(handle.part("thumb")?.state ?? {}));
      const input = renderPart(handle, "input", props.form === undefined ? { key: "input" } : { key: "input", form: props.form });
      const host: Record<string, unknown> = {
        ref: (node: unknown) => {
          control.value = node as HTMLElement | null;
        },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [track, thumb, input]);
    };
  },
});

/** Props for `Slider`. */
export type SliderProps = InstanceType<typeof Slider>["$props"];
