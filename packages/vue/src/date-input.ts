// The Vue adapter for `DateInput` on the headless path: the primitive owns the
// text machine, validity and stepping; the wrapper composes the field with the
// picker button, whose `▾` glyph is component-owned content placed here.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import { dateInputPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const DateInput = defineComponent({
  name: "DateInput",
  inheritAttrs: false,
  props: {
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
  setup(props, { attrs }) {
    const control = ref<HTMLInputElement | null>(null);
    const handle = usePrimitive(dateInputPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      min: props.min,
      max: props.max,
      today: props.today,
      disabled: props.disabled,
      readOnly: props.readOnly,
      label: props.label,
      locale: props.locale,
      pickable: props.pickable,
      pickerLabel: props.pickerLabel,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onInvalid: attrs["onInvalid"],
      onOpenPicker: attrs["onOpenPicker"],
    }));

    return () => {
      // The `▾` is component-owned content, so it is placed here: the kernel
      // has no content slot.
      const icon = renderPart(handle as never, "picker-icon", { key: "picker-icon" }, "▾");
      const picker = renderPart(handle as never, "picker", { key: "picker" }, [icon]);
      const field = renderPart(handle as never, "input", {
        key: "input",
        id: props.id,
        ref: (node: unknown) => {
          control.value = node as HTMLInputElement | null;
        },
      });
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange" || key === "onInvalid" || key === "onOpenPicker") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [field, picker]);
    };
  },
});

/** Props for `DateInput`. */
export type DateInputProps = InstanceType<typeof DateInput>["$props"];
