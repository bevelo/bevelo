// The Vue adapter for `Textarea` on the headless path: the primitive owns the
// value machine, the count and the clear behaviour; Vue owns the elements.
// Composition order is control, then the live count, then the clear button —
// the order the view-based component rendered.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import { textareaPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const Textarea = defineComponent({
  name: "Textarea",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, default: "" },
    rows: { type: Number, default: 2 },
    cols: { type: Number, default: 0 },
    resize: { type: String, default: "vertical" },
    maxLength: { type: Number, default: 0 },
    showCount: { type: Boolean, default: false },
    autoResize: { type: Boolean, default: false },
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
    clearLabel: { type: String, default: "Clear" },
  },
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(textareaPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      rows: props.rows,
      cols: props.cols,
      resize: props.resize,
      maxLength: props.maxLength,
      showCount: props.showCount,
      autoResize: props.autoResize,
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
      clearLabel: props.clearLabel,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onEnter: attrs["onEnter"],
      onClear: attrs["onClear"],
    }));

    const control = ref<HTMLTextAreaElement | null>(null);
    const kernel = handle.api as {
      value(): string;
      setValue(next: string): void;
      clear(): void;
    };
    expose({
      value: () => kernel.value(),
      setValue: (next: string) => kernel.setValue(next),
      clear: () => {
        kernel.clear();
        control.value?.focus();
      },
      focus: () => control.value?.focus(),
    });

    return () => {
      const controlNode = renderPart(
        handle as never,
        "control",
        {
          key: "control",
          ref: (node: unknown) => {
            control.value = node as HTMLTextAreaElement | null;
          },
        },
      );
      // The counter's copy is the primitive's own text, so the wrapper and the
      // kernel cannot disagree about the format.
      const counterState = handle.part("counter")?.state as { readonly text?: string } | undefined;
      const counter = renderPart(
        handle as never,
        "counter",
        { key: "counter" },
        counterState?.text ?? "",
      );
      const icon = renderPart(handle as never, "clear-icon", { key: "clear-icon" }, "×");
      const clear = renderPart(
        handle as never,
        "clear",
        { key: "clear" },
        [icon],
      );
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (["onChange", "onValueChange", "onEnter", "onClear"].includes(key)) continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [controlNode, counter, clear]);
    };
  },
});

/** Props for `Textarea`. */
export type TextareaProps = InstanceType<typeof Textarea>["$props"];
