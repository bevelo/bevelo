// <bevelo-password-input> — strict custom element: the field, a show/hide toggle,
// the strength meter and a Caps Lock warning. Form-associated: the password is
// submitted under the host's `name`.
//
// @stable — follows semver.

import { passwordInputPrimitive } from "@bevelo/core/primitives/password-input";
import type { PrimitivePasswordInputApi } from "@bevelo/core/primitives/password-input";
import { defineStrictElement } from "../strict/element";
import { fieldApi } from "../strict/field-api";
import { formField } from "../strict/form-value";
import { reportEvent } from "../runtime/events";

export const UiPasswordInputElement = defineStrictElement(passwordInputPrimitive, {
  tag: "bevelo-password-input",
  form: formField("value"),
  bindings: {
    // Not primitive options: they land on the native input in `compose`.
    readOnly: "boolean",
    required: "boolean",
    invalid: "boolean",
    autocomplete: "text",
  },
  events: {
    onChange: "bevelo-change",
  },
  extendApi: (api: PrimitivePasswordInputApi, host) => {
    const read = (): { shown?: boolean; capsLock?: boolean } =>
      (host as unknown as { instance: { get(): unknown } }).instance.get() as { shown?: boolean; capsLock?: boolean };
    const shown = (): boolean => read().shown === true;
    return {
      ...fieldApi({ ...api, clear: () => api.setValue("") }, host),
      getValue: () => api.value(),
      clear: () => api.setValue(""),
      isVisible: shown,
      revealed: shown,
      setVisible: (next: boolean) => (next ? api.reveal() : api.hide()),
      toggleVisible: () => api.toggleReveal(),
      capsLock: () => read().capsLock === true,
    };
  },
  // The primitive keeps the visibility as state and reports no change, so the
  // element watches it and dispatches `bevelo-visible-change`.
  bind: (host, instance) => {
    const shown = (): boolean => (instance.get() as { shown?: boolean }).shown === true;
    let lastShown = shown();
    return instance.subscribe(() => {
      const next = shown();
      if (next === lastShown) return;
      lastShown = next;
      reportEvent(host, "bevelo-visible-change", [next]);
    });
  },
  compose: ({ part, instance, options, slotted }) => {
    const state = instance.get() as { shown?: boolean };
    const field: {
      readonly?: true;
      required?: true;
      "aria-invalid"?: "true";
      autocomplete?: string;
    } = {};
    if (options.readOnly === true) field.readonly = true;
    if (options.required === true) field.required = true;
    if (options.invalid === true) field["aria-invalid"] = "true";
    if (typeof options.autocomplete === "string" && options.autocomplete !== "") field.autocomplete = options.autocomplete;
    const custom = slotted(state.shown === true ? "hide" : "show");
    const hint = (instance.part("hint")?.state as { text?: string } | undefined)?.text ?? "";
    const bars = [0, 1, 2, 3].map((index) => part("strength-level", [], {}, { index }));
    return [
      part("root", [
        part("control", [], field),
        part("toggle", custom.length > 0 ? [...custom] : [state.shown === true ? "Hide" : "Show"]),
        part("hint", [hint]),
        part("caps-lock", ["Caps Lock is on."]),
        part("strength", bars),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-password-input": InstanceType<typeof UiPasswordInputElement>;
  }
}
