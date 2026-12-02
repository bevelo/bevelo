// <bevelo-password-input> — strict custom element: the field, a show/hide toggle,
// the strength meter and a Caps Lock warning. Form-associated: the password is
// submitted under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { passwordInputPrimitive } from "@bevelo/core/primitives/password-input";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiPasswordInputElement = defineStrictElement(passwordInputPrimitive, {
  tag: "bevelo-password-input",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, instance }) => {
    const state = instance.get() as { shown?: boolean };
    const hint = (instance.part("hint")?.state as { text?: string } | undefined)?.text ?? "";
    const bars = [0, 1, 2, 3].map((index) => part("strength-level", [], {}, { index }));
    return [
      part("root", [
        part("control"),
        part("toggle", [state.shown === true ? "Hide" : "Show"]),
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
