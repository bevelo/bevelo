// The Vue adapter for `TokenInput`: the primitive owns
// the token machine, the chip tab stop and the suggestion filtering; Vue owns
// the chips, the editor and the focus orchestration (delete returns focus to
// the field, arrows move the tab stop).
//
// @stable — follows semver.

import { defineComponent, h, Fragment, ref } from "vue";
import { tokenInputPrimitive } from "@bevelo/core";
import type { PrimitiveToken, PrimitiveTokenInputApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(tokenInputPrimitive, {
  modelValue: ["tokens", "onChange"],
  tokens: ["tokens", "onChange"],
  inputValue: ["inputValue", "onInput"],
});

const NO_TOKENS: readonly PrimitiveToken[] = [];

/** The tokens as the structured values `getValue` and `submit` report. */
const tokenValues = (tokens: readonly PrimitiveToken[]) =>
  tokens.map((token) => ({ id: token.id, type: "token", value: token.id, label: token.label }));
const NO_SUGGESTIONS: readonly string[] = [];

export const TokenInput = defineComponent({
  name: "TokenInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    tokens: { type: Array, required: false },
    inputValue: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    placeholder: { type: String, default: "" },
    suggestions: { type: Array, required: false },
    /** Shows the tokens but refuses every add and remove, staying focusable. */
    readOnly: { type: Boolean, default: false },
  },
  emits: {
    ...schema.emits,
    /** Enter in an empty editor: the tokens, as `{ id, type, value, label }` values. */
    submit: (_value: readonly { id: string; type: string; value: string; label: string }[]) => true,
  },
  setup(props, { attrs, slots, expose, emit }) {
    const handle = usePrimitive(tokenInputPrimitive, schema.bind(props, () => ({
      tokens: (props.tokens as readonly PrimitiveToken[] | undefined) ?? NO_TOKENS,
      suggestions: (props.suggestions as readonly string[] | undefined) ?? NO_SUGGESTIONS,
      ...(props.readOnly ? { onChange: () => {} } : {}),
    })));
    const kernel = handle.api as PrimitiveTokenInputApi;
    const editorElement = ref<HTMLInputElement | null>(null);
    expose({
      api: {
        ...kernel,
        getValue: () => tokenValues(kernel.tokens()),
        getLabel: () => kernel.tokens().map((token) => token.label).join(", "),
        removeToken: (id: string) => kernel.remove(id),
        focus: () => editorElement.value?.focus(),
      },
    });
    const submitOnEnter = (event: KeyboardEvent): void => {
      if (event.key !== "Enter" || event.isComposing || (editorElement.value?.value ?? "") !== "") return;
      emit("submit", tokenValues(kernel.tokens()));
    };
    const api = handle.api as {
      visibleOptions(): readonly string[];
    };

    return () => {
      void handle.revision.value;
      const tokens = (props.tokens as readonly PrimitiveToken[] | undefined) ?? NO_TOKENS;

      const chips = renderPart(handle, "chips", { key: "chips" }, tokens.map((token, index) =>
        renderPart(handle, "input-token", { key: token.id }, [
          h("span", { "data-token-label": "" }, slots.token?.({ token, index }) ?? token.label),
          renderPart(
            handle,
            "input-token-remove",
            props.readOnly ? { key: `${token.id}-remove`, disabled: true } : { key: `${token.id}-remove` },
            "×",
            { index },
          ),
        ], { index }),
      ));

      const editor = renderPart(handle, "input-editor", {
        key: "input-editor",
        ...(props.readOnly ? { readonly: true } : {}),
        onKeydown: submitOnEnter,
        ref: (node: unknown) => {
          editorElement.value = node as HTMLInputElement | null;
        },
      });

      const visibleCount = api.visibleOptions().length;
      const listbox = renderPart(handle, "listbox", { key: "listbox" },
        Array.from({ length: visibleCount }, (_unused, index) =>
          renderPart(handle, "option", { key: index }, api.visibleOptions()[index], { index }),
        ));

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onInput" || key === "onChange" || key === "onQueryChange") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [
        h(Fragment, null, [chips, editor, listbox]),
      ]);
    };
  },
});

/** Props for `TokenInput`. */
export type TokenInputProps = InstanceType<typeof TokenInput>["$props"];
