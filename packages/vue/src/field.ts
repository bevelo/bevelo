// The Vue adapter for `Field` on the headless path: the primitive owns the id
// wiring and the state; Vue owns the caption, hint and error elements. The
// caption carries the required marker hidden from its accessible name; parts
// render while composed or while their text is not empty.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { VNodeChild } from "vue";
import { fieldPrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";
import { vueOptions } from "./options";

const schema = vueOptions(fieldPrimitive);

interface FieldState {
  label: string;
  hint: string;
  error: string;
  required?: boolean;
  composed?: boolean;
  set?: boolean;
}

/** Whether a part's element belongs in the whole component's markup. */
function shown(state: FieldState, text: string): boolean {
  return state.composed === true || text !== "";
}

/** The caption's content: the words, then the marker hidden from its name. */
function labelContent(state: FieldState): VNodeChild {
  return h(Fragment, null, [
    state.label,
    state.required === true
      ? h("span", { key: "required", "aria-hidden": "true", "data-required-marker": "" }, "*")
      : null,
  ]);
}

export const Field = defineComponent({
  name: "Field",
  inheritAttrs: false,
  props: {
    ...schema.props,
    id: { type: String, required: false },
    label: { type: String, required: false },
    hint: { type: String, required: false },
    error: { type: String, required: false },
    required: { type: Boolean, required: false },
    disabled: { type: Boolean, required: false },
    invalid: { type: Boolean, required: false },
    valid: { type: Boolean, required: false },
    parts: { type: Boolean, required: false },
    items: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(fieldPrimitive, schema.bind(props));

    const renderChildren = (given: unknown): VNodeChild => {
      if (given === undefined) return undefined;
      if (isDescriptionList(given)) {
        return descriptionNodes(given as readonly Child[]);
      }
      return given as VNodeChild;
    };

    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as FieldState;
      const label = renderPart(handle, "label", { key: "label" }, [labelContent(state)]);
      const description = renderPart(handle, "description", { key: "description" },
        state.hint === "" ? undefined : state.hint);
      const error = renderPart(handle, "error", { key: "error" },
        state.error === "" ? undefined : state.error);
      const legend = renderPart(handle, "legend", { key: "legend" }, state.label);
      const group = renderPart(handle, "group", { key: "group" }, renderChildren(props.items));
      const set = renderPart(handle, "set", { key: "set" }, [
        h(Fragment, null, [
          legend,
          group,
          shown(state, state.hint) ? description : null,
          shown(state, state.error) ? error : null,
        ]),
      ]);

      const slotContent = slots.default?.();
      const content = state.set === true
        ? set
        : h(Fragment, null, [
            shown(state, state.label) ? label : null,
            slotContent,
            shown(state, state.hint) ? description : null,
            shown(state, state.error) ? error : null,
          ]);

      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [content]);
    };
  },
});

/** Props for `Field`. */
export type FieldProps = InstanceType<typeof Field>["$props"];
