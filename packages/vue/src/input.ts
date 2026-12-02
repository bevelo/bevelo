// The Vue adapter for `Input` on the headless path: the primitive owns the
// value machine and the clear behaviour; Vue owns the elements and focus
// movement. Vue patches `value` on an input as a property, which is exactly
// the live controlled spelling the kernel's attributes describe; typing loops
// back through the primitive's own input listener.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import { inputPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const Input = defineComponent({
  name: "Input",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, default: "" },
    type: { type: String, default: "text" },
    placeholder: { type: String, default: "" },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    required: { type: Boolean, default: false },
    invalid: { type: Boolean, default: false },
    valid: { type: Boolean, default: false },
    name: { type: String, default: "" },
    label: { type: String, default: "" },
    autocomplete: { type: String, default: "" },
    inputMode: { type: String, default: "" },
    id: { type: String, default: "" },
    describedBy: { type: String, default: "" },
    clearable: { type: Boolean, default: false },
  },
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(inputPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      type: props.type,
      placeholder: props.placeholder,
      disabled: props.disabled,
      readOnly: props.readOnly,
      required: props.required,
      invalid: props.invalid,
      valid: props.valid,
      name: props.name,
      label: props.label,
      autocomplete: props.autocomplete,
      inputMode: props.inputMode,
      id: props.id,
      describedBy: props.describedBy,
      clearable: props.clearable,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onEnter: attrs["onEnter"],
      onClear: attrs["onClear"],
    }));

    const control = ref<HTMLInputElement | null>(null);
    const kernel = handle.api as {
      value(): string;
      setValue(next: string): void;
      enter(): void;
      clear(): void;
    };
    // The Vue-idiomatic controller surface: the kernel's verbs plus the one
    // that needs the element the wrapper owns.
    expose({
      value: () => kernel.value(),
      setValue: (next: string) => kernel.setValue(next),
      enter: () => kernel.enter(),
      clear: () => {
        kernel.clear();
        control.value?.focus();
      },
      focus: () => control.value?.focus(),
    });

    return () => {
      const icon = renderPart(handle as never, "clear-icon", { key: "clear-icon" }, "×");
      const clear = renderPart(
        handle as never,
        "clear",
        { key: "clear" },
        [icon],
      );
      const controlNode = renderPart(
        handle as never,
        "control",
        {
          key: "control",
          ref: (node: unknown) => {
            control.value = node as HTMLInputElement | null;
          },
        },
      );
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key.startsWith("on") && typeof value === "function") {
          // Host listeners on the control's events belong to the machine only
          // when the kernel names them; the rest fall through to the root.
          if (["onChange", "onValueChange", "onEnter", "onClear"].includes(key)) continue;
        }
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [controlNode, clear]);
    };
  },
});

/** Props for `Input`. */
export type InputProps = InstanceType<typeof Input>["$props"];
