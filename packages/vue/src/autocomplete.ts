// The Vue adapter for `Autocomplete` on the headless path: the primitive owns
// the query machine and the visible filtering; Vue owns the input, the rows,
// the blur-close wiring and the input's value re-assertion (the primitive
// refuses characters without a state change).
//
// `v-model` is the chosen value, `v-model:query` the typed text. The `option`
// slot renders a suggestion; `loading`, `empty`, `triggerIcon` and `clearIcon`
// replace the built-in texts and glyphs.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import { autocompletePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNode } from "./describe";
import { vueOptions } from "./options";

const schema = vueOptions(autocompletePrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
  query: ["query", "onInput"],
});

const noop = (): void => {};
const NO_OPTIONS: readonly string[] = [];

/** A suggestion's icon: a description, a string, or nothing. */
function iconNode(icon: unknown): VNodeChild {
  if (icon === null || icon === undefined || icon === false) {
    return undefined;
  }
  if (typeof icon === "string" || typeof icon === "number" || typeof icon === "bigint") {
    return String(icon);
  }
  if (typeof icon === "object" && "tag" in (icon as object)) {
    return descriptionNode(icon as Child, 0);
  }
  return undefined;
}

/** What the `option` slot receives: the suggestion and whether it is the active row. */
export interface AutocompleteOptionSlotProps {
  readonly option: string;
  readonly index: number;
  readonly active: boolean;
}

export const Autocomplete = defineComponent({
  name: "Autocomplete",
  inheritAttrs: false,
  props: {
    ...schema.props,
    options: { type: Array as PropType<readonly string[]>, required: false },
    label: { type: String, default: "" },
    id: { type: String, default: "" },
    /** Shown while `loading` is set. */
    loadingText: { type: String, default: "Loading" },
    /** Shown when no suggestion matches. */
    emptyText: { type: String, default: "No suggestions" },
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    option?: (props: AutocompleteOptionSlotProps) => VNodeChild;
    loading?: () => VNodeChild;
    empty?: () => VNodeChild;
    triggerIcon?: () => VNodeChild;
    clearIcon?: () => VNodeChild;
  }>,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(
      autocompletePrimitive,
      schema.bind(props, () => ({ options: props.options ?? NO_OPTIONS })),
    );
    const api = handle.api;

    return () => {
      void handle.revision.value;
      const labelNode = renderPart(handle, "label", { key: "label" }, props.label);
      const input = renderPart(handle, "input", { key: "input", onChange: noop });
      const triggerNode = renderPart(handle, "trigger", { key: "trigger" }, [
        h("span", { "aria-hidden": "true" }, slots.triggerIcon?.() ?? "▾"),
      ]);
      const clearNode = renderPart(handle, "clear", { key: "clear" }, slots.clearIcon?.() ?? "×");
      const loadingNode = renderPart(handle, "loading", { key: "loading" }, slots.loading?.() ?? props.loadingText);
      const emptyNode = renderPart(handle, "empty", { key: "empty" }, slots.empty?.() ?? props.emptyText);

      const icons = props.optionIcons;
      const rows = api.visible().map((option, index) => {
        const active = (handle.part("option", { index })?.state as { active?: boolean } | undefined)?.active === true;
        const content =
          slots.option !== undefined
            ? [slots.option({ option, index, active })]
            : [
                renderPart(handle, "option-icon", { key: `${option}-icon` }, iconNode(icons?.[option]), { index }),
                renderPart(handle, "option-label", { key: `${option}-label` }, option, { index }),
              ];
        return renderPart(handle, "option", { key: option }, [h(Fragment, null, content)], { index });
      });
      const listbox = renderPart(handle, "listbox", { key: "listbox" }, rows);
      const popup = renderPart(handle, "popup", { key: "popup" }, [
        h(Fragment, null, [loadingNode, emptyNode, listbox]),
      ]);
      return renderPart(handle, "root", { ...attrs }, [
        h(Fragment, null, [labelNode, input, triggerNode, clearNode, popup]),
      ]);
    };
  },
});

/** Props for `Autocomplete`. */
export type AutocompleteProps = InstanceType<typeof Autocomplete>["$props"];
