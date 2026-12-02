// <bevelo-token-input> — strict custom element: chips for the entered tokens, an
// editor that commits new ones, and a suggestion listbox. Form-associated:
// each token's label is one entry under the host's `name`.
//
// @stable — follows semver.

import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
import type { PrimitiveToken, PrimitiveTokenInputApi } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { reportEvent } from "../runtime/events";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

const tokenValues = (tokens: readonly PrimitiveToken[]) =>
  tokens.map((token) => ({ id: token.id, type: "token", value: token.id, label: token.label }));

const readOnlyOf = (host: HTMLElement): boolean => host.hasAttribute("read-only");

export const UiTokenInputElement = defineStrictElement(tokenInputPrimitive, {
  tag: "bevelo-token-input",
  form: formField("tokens"),
  bindings: {
    // Not a primitive option: the element refuses every add and remove itself.
    readOnly: "boolean",
  },
  events: {
    onChange: "bevelo-change",
    onInput: "bevelo-input",
  },
  // `renderToken(token, index)` returns a chip's content (nodes, text or a
  // description list) in place of the token's label.
  properties: ["renderToken"],
  extendApi: (api: PrimitiveTokenInputApi, host) => ({
    ...api,
    getValue: () => tokenValues(api.tokens()),
    getLabel: () => api.tokens().map((token) => token.label).join(", "),
    removeToken: (id: string) => api.remove(id),
    focus: () => host.querySelector<HTMLElement>("[data-part='input-editor']")?.focus(),
  }),
  // Enter in an empty editor dispatches `bevelo-submit` with the tokens. A
  // read-only element stops, before the primitive sees them, the keys and
  // presses that would add or remove a token.
  bind: (host, instance) => {
    const editorOf = (target: EventTarget | null): HTMLInputElement | undefined =>
      target instanceof HTMLInputElement && target.getAttribute("data-part") === "input-editor" ? target : undefined;
    const keydown = (event: KeyboardEvent): void => {
      if (readOnlyOf(host) && (event.key === "Enter" || event.key === "Backspace" || event.key === "Delete")) {
        event.stopPropagation();
        event.preventDefault();
      }
      const editor = editorOf(event.target);
      if (editor === undefined || event.key !== "Enter" || event.isComposing || editor.value !== "") return;
      reportEvent(host, "bevelo-submit", [tokenValues((instance.api as PrimitiveTokenInputApi).tokens())]);
    };
    const press = (event: Event): void => {
      if (!readOnlyOf(host) || !(event.target instanceof Element)) return;
      if (event.target.closest("[data-part='option'], [data-part='input-token-remove']") === null) return;
      event.stopPropagation();
      event.preventDefault();
    };
    host.addEventListener("keydown", keydown, true);
    host.addEventListener("click", press, true);
    host.addEventListener("pointerdown", press, true);
    return () => {
      host.removeEventListener("keydown", keydown, true);
      host.removeEventListener("click", press, true);
      host.removeEventListener("pointerdown", press, true);
    };
  },
  compose: ({ part, instance, options, host }) => {
    const readOnly = options.readOnly === true;
    const renderToken = (host as unknown as { renderToken?: unknown } | undefined)?.renderToken;
    const content = (token: PrimitiveToken, index: number): (Child | Node)[] =>
      typeof renderToken === "function"
        ? asChildren((renderToken as (token: PrimitiveToken, index: number) => unknown)(token, index))
        : [token.label];
    const tokens = (options.tokens ?? []) as readonly PrimitiveToken[];
    const chips = tokens.map((token, index) =>
      part(
        "input-token",
        [
          { tag: "span", key: "label", attrs: { "data-token-label": "" }, children: content(token, index) as Child[] },
          part("input-token-remove", ["×"], readOnly ? { disabled: true } : {}, { index }),
        ],
        { key: token.id },
        { index },
      ),
    );
    const visible = (instance.api as { visibleOptions(): readonly string[] }).visibleOptions();
    const suggestions = visible.map((option, index) => part("option", [option], { key: option }, { index }));
    return [part("root", [part("chips", chips), part("input-editor", [], readOnly ? { readonly: true } : {}), part("listbox", suggestions)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-token-input": InstanceType<typeof UiTokenInputElement>;
  }
}
