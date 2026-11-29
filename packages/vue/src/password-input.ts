// The Vue adapter for `PasswordInput` on the headless path: the primitive owns
// the reveal machine, the strength meter and the Caps Lock hint; Vue owns the
// elements and the one DOM detail the kernel cannot — restoring the caret when
// the input's type flips.
//
// @stable — follows semver.

import { defineComponent, ref, watchPostEffect } from "vue";
import { passwordInputPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

type Caret = { readonly start: number; readonly end: number };

export const PasswordInput = defineComponent({
  name: "PasswordInput",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, default: "" },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "Password" },
    visible: { type: Boolean, default: false },
    id: { type: String, default: "" },
    showStrength: { type: Boolean, default: true },
  },
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(passwordInputPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      disabled: props.disabled,
      label: props.label,
      visible: props.visible,
      id: props.id,
      showStrength: props.showStrength,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));

    const control = ref<HTMLInputElement | null>(null);
    const caret = ref<Caret | null>(null);
    let previousShown: boolean | null = null;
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

    // The type changed, so put the caret back where it was before the swap.
    // Runs post-render so the input's type attribute is already patched.
    watchPostEffect(() => {
      void handle.revision.value;
      const shown = (handle.instance.get() as { shown?: boolean }).shown === true;
      if (previousShown === null) {
        previousShown = shown;
        return;
      }
      if (previousShown === shown) return;
      previousShown = shown;
      const node = control.value;
      const saved = caret.value;
      caret.value = null;
      if (node === null || saved === null) return;
      node.focus();
      node.setSelectionRange(saved.start, saved.end);
    });

    return () => {
      const state = handle.state as { shown?: boolean };
      const hintState = handle.part("hint")?.state as { readonly text?: string } | undefined;
      const bars = [0, 1, 2, 3].map((index) =>
        renderPart(handle as never, "bar", { key: "bar:" + String(index) }, undefined, { index }),
      );
      const strength = renderPart(handle as never, "strength", { key: "strength" }, bars as never);
      const capsLock = renderPart(handle as never, "caps-lock", { key: "caps-lock" }, "Caps Lock is on.");
      const hint = renderPart(handle as never, "hint", { key: "hint" }, hintState?.text ?? "");
      const toggle = renderPart(
        handle as never,
        "toggle",
        {
          key: "toggle",
          onMousedown: () => {
            const node = control.value;
            if (node === null) return;
            // Before the press moves focus; the primitive's mousedown listener
            // then prevents that move, so the caret is still meaningful after
            // the render.
            caret.value =
              document.activeElement === node
                ? { start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 }
                : null;
          },
        },
        state.shown === true ? "Hide" : "Show",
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
        if (key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [controlNode, toggle, hint, capsLock, strength]);
    };
  },
});

/** Props for `PasswordInput`. */
export type PasswordInputProps = InstanceType<typeof PasswordInput>["$props"];
