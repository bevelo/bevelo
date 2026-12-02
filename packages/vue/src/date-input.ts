// The Vue adapter for `DateInput` on the headless path: the primitive owns the
// text machine, validity and stepping; the wrapper composes the field with the
// picker button, whose `▾` glyph is component-owned content placed here.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import { dateInputPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(dateInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const DateInput = defineComponent({
  name: "DateInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    min: { type: String, required: false },
    max: { type: String, required: false },
    today: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "Date" },
    locale: { type: String, default: "en-US" },
    pickable: { type: Boolean, default: true },
    pickerLabel: { type: String, default: "" },
    id: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const control = ref<HTMLInputElement | null>(null);
    const handle = usePrimitive(dateInputPrimitive, schema.bind(props));

    return () => {
      // The `▾` is component-owned content, so it is placed here: the kernel
      // has no content slot.
      const icon = renderPart(handle, "picker-icon", { key: "picker-icon" }, "▾");
      const picker = renderPart(handle, "picker", { key: "picker" }, [icon]);
      const field = renderPart(handle, "input", {
        key: "input",
        id: props.id,
        ref: (node: unknown) => {
          control.value = node as HTMLInputElement | null;
        },
      });
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [field, picker]);
    };
  },
});

/** Props for `DateInput`. */
export type DateInputProps = InstanceType<typeof DateInput>["$props"];
