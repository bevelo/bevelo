// The Vue adapter for `TokenInput` on the headless path: the primitive owns
// the token machine, the chip tab stop and the suggestion filtering; Vue owns
// the chips, the editor and the focus orchestration (delete returns focus to
// the field, arrows move the tab stop).
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { tokenInputPrimitive } from "@ui-kit/core";
import type { PrimitiveToken } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

const NO_TOKENS: readonly PrimitiveToken[] = [];
const NO_SUGGESTIONS: readonly string[] = [];

export const TokenInput = defineComponent({
  name: "TokenInput",
  inheritAttrs: false,
  props: {
    tokens: { type: Array, required: false },
    inputValue: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    placeholder: { type: String, default: "" },
    suggestions: { type: Array, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(tokenInputPrimitive, () => ({
      tokens: (props.tokens as readonly PrimitiveToken[] | undefined) ?? NO_TOKENS,
      inputValue: props.inputValue,
      disabled: props.disabled,
      label: props.label,
      placeholder: props.placeholder,
      suggestions: (props.suggestions as readonly string[] | undefined) ?? NO_SUGGESTIONS,
      onChange: attrs["onChange"],
      onTokensChange: attrs["onTokensChange"],
      onInput: attrs["onInput"],
      onInputValueChange: attrs["onInputValueChange"],
      onQueryChange: attrs["onQueryChange"],
    }));
    const api = handle.api as {
      visibleOptions(): readonly string[];
    };

    return () => {
      void handle.revision.value;
      const tokens = (props.tokens as readonly PrimitiveToken[] | undefined) ?? NO_TOKENS;

      const chips = renderPart(handle as never, "chips", { key: "chips" }, tokens.map((token, index) =>
        renderPart(handle as never, "input-token", { key: token.id }, [
          h("span", { "data-token-label": "" }, token.label),
          renderPart(handle as never, "input-token-remove", { key: `${token.id}-remove` }, "×", { index }),
        ], { index }),
      ) as never);

      const editor = renderPart(handle as never, "input-editor", { key: "input-editor" });

      const visibleCount = api.visibleOptions().length;
      const listbox = renderPart(handle as never, "listbox", { key: "listbox" },
        Array.from({ length: visibleCount }, (_unused, index) =>
          renderPart(handle as never, "option", { key: index }, api.visibleOptions()[index], { index }),
        ) as never);

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key.startsWith("onTokens") || key.startsWith("onInput") || key === "onChange" || key === "onQueryChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [chips, editor, listbox] as never),
      ]);
    };
  },
});

/** Props for `TokenInput`. */
export type TokenInputProps = InstanceType<typeof TokenInput>["$props"];
