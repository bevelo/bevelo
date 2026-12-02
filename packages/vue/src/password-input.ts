// The Vue adapter for `PasswordInput` on the headless path: the primitive owns
// the reveal machine, the strength meter and the Caps Lock hint; Vue owns the
// elements and the one DOM detail the kernel cannot — restoring the caret when
// the input's type flips.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import { passwordInputPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(passwordInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const PasswordInput = defineComponent({
  name: "PasswordInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: String, required: false },
    defaultValue: { type: String, default: "" },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "Password" },
    visible: { type: Boolean, default: false },
    id: { type: String, default: "" },
    showStrength: { type: Boolean, default: true },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(passwordInputPrimitive, schema.bind(props));

    const control = ref<HTMLInputElement | null>(null);
    const kernel = handle.api as {
      value(): string;
      setValue(next: string): void;
      reveal(): void;
      hide(): void;
      toggleReveal(): void;
      strength(): number;
    };
    expose({
      value: () => kernel.value(),
      setValue: (next: string) => kernel.setValue(next),
      reveal: () => kernel.reveal(),
      hide: () => kernel.hide(),
      toggleReveal: () => kernel.toggleReveal(),
      strength: () => kernel.strength(),
      focus: () => control.value?.focus(),
    });

    return () => {
      const state = handle.state as { shown?: boolean };
      const hintState = handle.part("hint")?.state as { readonly text?: string } | undefined;
      const bars = [0, 1, 2, 3].map((index) =>
        renderPart(handle, "strength-level", { key: "bar:" + String(index) }, undefined, { index }),
      );
      const strength = renderPart(handle, "strength", { key: "strength" }, bars);
      const capsLock = renderPart(handle, "caps-lock", { key: "caps-lock" }, "Caps Lock is on.");
      const hint = renderPart(handle, "hint", { key: "hint" }, hintState?.text ?? "");
      const toggle = renderPart(
        handle,
        "toggle",
        {
          key: "toggle",
        },
        state.shown === true ? "Hide" : "Show",
      );
      const controlNode = renderPart(
        handle,
        "control",
        {
          key: "control",
          ref: (node: unknown) => {
            control.value = node as HTMLInputElement | null;
          },
        },
      );
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [controlNode, toggle, hint, capsLock, strength]);
    };
  },
});

/** Props for `PasswordInput`. */
export type PasswordInputProps = InstanceType<typeof PasswordInput>["$props"];
