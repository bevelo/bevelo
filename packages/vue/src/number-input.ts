// The Vue adapter for `NumberInput` on the headless path: the primitive owns
// the value machine and the step arithmetic; the wrapper binds `createRepeat`
// to each stepper button's element, exactly as the legacy component's bind did.
// A repeat tick focuses the field and steps.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { numberInputPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { vueOptions } from "./options";

const schema = vueOptions(numberInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const NumberInput = defineComponent({
  name: "NumberInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(numberInputPrimitive, schema.bind(props));
    return () => {
      const control = renderPart(handle, "control", { key: "control" });
      const decrement = renderPart(handle, "decrement", { key: "decrement" });
      const increment = renderPart(handle, "increment", { key: "increment" });
      const group = renderPart(handle, "group", { key: "group" }, [control, decrement, increment]);
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [group, hiddenInputPart(handle, "input")]);
    };
  },
});

/** Props for `NumberInput`. */
export type NumberInputProps = InstanceType<typeof NumberInput>["$props"];
