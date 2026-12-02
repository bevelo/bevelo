// The Vue adapter for `TokenInput` on the headless path: the primitive owns
// the token machine, the chip tab stop and the suggestion filtering; Vue owns
// the chips, the editor and the focus orchestration (delete returns focus to
// the field, arrows move the tab stop).
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { tokenInputPrimitive } from "@bevelo/core";
import type { PrimitiveToken } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(tokenInputPrimitive, {
  modelValue: ["tokens", "onChange"],
  tokens: ["tokens", "onChange"],
  inputValue: ["inputValue", "onInput"],
});

const NO_TOKENS: readonly PrimitiveToken[] = [];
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
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(tokenInputPrimitive, schema.bind(props, () => ({
      tokens: (props.tokens as readonly PrimitiveToken[] | undefined) ?? NO_TOKENS,
      suggestions: (props.suggestions as readonly string[] | undefined) ?? NO_SUGGESTIONS,
    })));
    const api = handle.api as {
      visibleOptions(): readonly string[];
    };

    return () => {
      void handle.revision.value;
      const tokens = (props.tokens as readonly PrimitiveToken[] | undefined) ?? NO_TOKENS;

      const chips = renderPart(handle, "chips", { key: "chips" }, tokens.map((token, index) =>
        renderPart(handle, "input-token", { key: token.id }, [
          h("span", { "data-token-label": "" }, token.label),
          renderPart(handle, "input-token-remove", { key: `${token.id}-remove` }, "×", { index }),
        ], { index }),
      ));

      const editor = renderPart(handle, "input-editor", { key: "input-editor" });

      const visibleCount = api.visibleOptions().length;
      const listbox = renderPart(handle, "listbox", { key: "listbox" },
        Array.from({ length: visibleCount }, (_unused, index) =>
          renderPart(handle, "option", { key: index }, api.visibleOptions()[index], { index }),
        ));

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key.startsWith("onTokens") || key.startsWith("onInput") || key === "onChange" || key === "onQueryChange") continue;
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
