// The Vue adapter for `Autocomplete` on the headless path: the primitive owns
// the query machine and the visible filtering; Vue owns the input, the rows,
// the blur-close wiring and the input's value re-assertion (the primitive
// refuses characters without a state change).
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { autocompletePrimitive } from "@ui-kit/core";
import type { Child } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNode } from "./describe";

const noop = (): void => {};
const NO_OPTIONS: readonly string[] = [];

/** A suggestion's icon: a description, a string, or nothing. */
function iconNode(icon: unknown): unknown {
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

export const Autocomplete = defineComponent({
  name: "Autocomplete",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    query: { type: String, required: false },
    options: { type: Array, required: false },
    label: { type: String, default: "" },
    showLabel: { type: Boolean, default: false },
    trigger: { type: Boolean, default: false },
    optionIcons: { type: Object, required: false },
    disabled: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    filter: { type: Function, required: false },
    id: { type: String, default: "" },
    idSeed: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(autocompletePrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      query: props.query,
      options: (props.options as readonly string[] | undefined) ?? NO_OPTIONS,
      label: props.label,
      showLabel: props.showLabel,
      trigger: props.trigger,
      optionIcons: props.optionIcons,
      disabled: props.disabled,
      loading: props.loading,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onInput: attrs["onInput"],
      onQueryChange: attrs["onQueryChange"],
      filter: props.filter,
      id: props.id,
      idSeed: props.idSeed,
    }));
    const api = handle.api as {
      visible(): readonly string[];
    };

    return () => {
      void handle.revision.value;
      const labelNode = renderPart(handle as never, "label", { key: "label" }, props.label);
      const input = renderPart(handle as never, "input", {
        key: "input",
        onChange: noop,
      });
      const triggerNode = renderPart(handle as never, "trigger", { key: "trigger" }, [
        h("span", { "aria-hidden": "true" }, "▾"),
      ]);
      const clearNode = renderPart(handle as never, "clear", { key: "clear" }, "×");
      const loadingNode = renderPart(handle as never, "loading", { key: "loading" }, "Loading");
      const emptyNode = renderPart(handle as never, "empty", { key: "empty" }, "No suggestions");

      const icons = props.optionIcons as Record<string, unknown> | undefined;
      const rows = api.visible().map((option, index) => {
        const icon = icons?.[option];
        const iconPart = renderPart(
          handle as never,
          "option-icon",
          { key: `${option}-icon` },
          icon === undefined ? undefined : (iconNode(icon) as never),
          { index },
        );
        const text = renderPart(handle as never, "option-label", { key: `${option}-label` }, option, { index });
        return renderPart(handle as never, "option", { key: option }, [
          h(Fragment, null, [iconPart, text] as never),
        ], { index });
      });
      const listbox = renderPart(handle as never, "listbox", { key: "listbox" }, rows as never);
      const popup = renderPart(handle as never, "popup", { key: "popup" }, [
        h(Fragment, null, [loadingNode, emptyNode, listbox] as never),
      ]);

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (["onChange", "onValueChange", "onInput", "onQueryChange"].includes(key)) continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [labelNode, input, triggerNode, clearNode, popup] as never),
      ]);
    };
  },
});

/** Props for `Autocomplete`. */
export type AutocompleteProps = InstanceType<typeof Autocomplete>["$props"];
