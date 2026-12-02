// The Vue adapter for `Textarea`: the primitive owns the
// value machine, the count and the clear behaviour; Vue owns the elements.
// Composition order is control, then the live count, then the clear button.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import { textareaPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(textareaPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const Textarea = defineComponent({
  name: "Textarea",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(textareaPrimitive, schema.bind(props));

    const control = ref<HTMLTextAreaElement | null>(null);
    const kernel = handle.api as {
      value(): string;
      setValue(next: string): void;
      enter(): void;
      clear(): void;
    };
    expose({
      api: {
        value: () => kernel.value(),
        setValue: (next: string) => kernel.setValue(next),
        enter: () => kernel.enter(),
        clear: () => {
          kernel.clear();
          control.value?.focus();
        },
        focus: () => control.value?.focus(),
      },
    });

    return () => {
      const controlNode = renderPart(
        handle,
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
        handle,
        "counter",
        { key: "counter" },
        counterState?.text ?? "",
      );
      const icon = renderPart(handle, "clear-icon", { key: "clear-icon" }, "×");
      const clear = renderPart(
        handle,
        "clear",
        { key: "clear" },
        [icon],
      );
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [controlNode, counter, clear]);
    };
  },
});

/** Props for `Textarea`. */
export type TextareaProps = InstanceType<typeof Textarea>["$props"];
