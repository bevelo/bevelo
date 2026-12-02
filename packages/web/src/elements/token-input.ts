// <bevelo-token-input> — strict custom element: chips for the entered tokens, an
// editor that commits new ones, and a suggestion listbox. Form-associated:
// each token's label is one entry under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
import type { PrimitiveToken } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiTokenInputElement = defineStrictElement(tokenInputPrimitive, {
  tag: "bevelo-token-input",
  form: formField("tokens"),
  events: {
    onChange: "bevelo-change",
    onInput: "bevelo-input",
  },
  compose: ({ part, instance, options }) => {
    const tokens = (options.tokens ?? []) as readonly PrimitiveToken[];
    const chips = tokens.map((token, index) =>
      part(
        "input-token",
        [
          { tag: "span", key: "label", attrs: { "data-token-label": "" }, children: [token.label] },
          part("input-token-remove", ["×"], {}, { index }),
        ],
        { key: token.id },
        { index },
      ),
    );
    const visible = (instance.api as { visibleOptions(): readonly string[] }).visibleOptions();
    const suggestions = visible.map((option, index) => part("option", [option], { key: option }, { index }));
    return [part("root", [part("chips", chips), part("input-editor"), part("listbox", suggestions)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-token-input": InstanceType<typeof UiTokenInputElement>;
  }
}
