// The Vue adapter for `PasswordInput`: the primitive owns
// the reveal machine, the strength meter and the Caps Lock hint; Vue owns the
// elements and the one DOM detail the kernel cannot — restoring the caret when
// the input's type flips.
//
// @stable — follows semver.

import { defineComponent, onBeforeUnmount, ref } from "vue";
import type { PrimitivePasswordInputApi } from "@bevelo/core";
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
    /** Refuses edits while staying focusable; lands on the native input. */
    readOnly: { type: Boolean, default: false },
    /** Blocks form submission while empty; lands on the native input. */
    required: { type: Boolean, default: false },
    /** Marks the native input `aria-invalid`. */
    invalid: { type: Boolean, default: false },
    /** The native input's form field name. */
    name: { type: String, required: false },
    /** The id of a form elsewhere in the page that the native input joins. */
    form: { type: String, required: false },
    /** The native input's `autocomplete` hint, such as `current-password`. */
    autocomplete: { type: String, required: false },
  },
  emits: {
    ...schema.emits,
    /** The characters became readable (`true`) or masked again (`false`). */
    visibleChange: (_visible: boolean) => true,
  },
  setup(props, { attrs, slots, expose, emit }) {
    const handle = usePrimitive(passwordInputPrimitive, schema.bind(props));

    const control = ref<HTMLInputElement | null>(null);
    const kernel = handle.api as PrimitivePasswordInputApi;
    const read = (): { shown?: boolean; capsLock?: boolean } =>
      handle.instance.get() as { shown?: boolean; capsLock?: boolean };
    const shown = (): boolean => read().shown === true;
    expose({
      api: {
        ...kernel,
        getValue: () => kernel.value(),
        clear: () => kernel.setValue(""),
        isVisible: shown,
        revealed: shown,
        setVisible: (next: boolean) => (next ? kernel.reveal() : kernel.hide()),
        toggleVisible: () => kernel.toggleReveal(),
        capsLock: () => read().capsLock === true,
        focus: () => control.value?.focus(),
      },
    });

    // The primitive keeps the visibility as state and reports no change, so
    // the wrapper watches it.
    let lastShown = shown();
    const unsubscribe = handle.instance.subscribe(() => {
      const next = shown();
      if (next === lastShown) return;
      lastShown = next;
      emit("visibleChange", next);
    });
    onBeforeUnmount(unsubscribe);

    return () => {
      const state = handle.state as { shown?: boolean; capsLock?: boolean };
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
        slots.toggle?.({ visible: state.shown === true, capsLock: state.capsLock === true }) ??
          (state.shown === true ? "Hide" : "Show"),
      );
      const controlNode = renderPart(
        handle,
        "control",
        {
          key: "control",
          ...(props.name === undefined ? {} : { name: props.name }),
          ...(props.form === undefined ? {} : { form: props.form }),
          ...(props.autocomplete === undefined ? {} : { autocomplete: props.autocomplete }),
          ...(props.required ? { required: true } : {}),
          ...(props.readOnly ? { readonly: true } : {}),
          ...(props.invalid ? { "aria-invalid": "true" } : {}),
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
