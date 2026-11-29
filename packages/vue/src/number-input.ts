// The Vue adapter for `NumberInput` on the headless path: the primitive owns
// the value machine and the step arithmetic; the wrapper binds `createRepeat`
// to each stepper button's element, exactly as the legacy component's bind did.
// A repeat tick focuses the field and steps.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { numberInputPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";

export const NumberInput = defineComponent({
  name: "NumberInput",
  inheritAttrs: false,
  props: {
    value: { type: [Number, String], required: false },
    defaultValue: { type: [Number, String], required: false },
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    step: { type: Number, required: false },
    precision: { type: Number, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "" },
    name: { type: String, default: "" },
    format: { type: Function, required: false },
    parse: { type: Function, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(numberInputPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      min: props.min,
      max: props.max,
      step: props.step,
      precision: props.precision,
      disabled: props.disabled,
      readOnly: props.readOnly,
      label: props.label,
      name: props.name,
      format: props.format,
      parse: props.parse,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));
    return () => {
      const control = renderPart(handle as never, "control", { key: "control" });
      const decrement = renderPart(handle as never, "decrement", { key: "decrement" });
      const increment = renderPart(handle as never, "increment", { key: "increment" });
      const group = renderPart(handle as never, "group", { key: "group" }, [control, decrement, increment]);
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [group, hiddenInputPart(handle as never, "input")]);
    };
  },
});

/** Props for `NumberInput`. */
export type NumberInputProps = InstanceType<typeof NumberInput>["$props"];
