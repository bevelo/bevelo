// The Vue adapter for `Field` on the headless path: the primitive owns the id
// wiring and the state; Vue owns the caption, hint and error elements. The
// caption carries the required marker hidden from its accessible name; parts
// render while composed or while their text is not empty.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { fieldPrimitive } from "@ui-kit/core";
import type { Child } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";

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
function labelContent(state: FieldState): unknown {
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
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(fieldPrimitive, () => ({
      id: props.id,
      label: props.label,
      hint: props.hint,
      error: props.error,
      required: props.required,
      disabled: props.disabled,
      invalid: props.invalid,
      valid: props.valid,
      parts: props.parts,
      items: props.items,
    }));

    const renderChildren = (given: unknown): unknown => {
      if (given === undefined) return undefined;
      if (isDescriptionList(given)) {
        return descriptionNodes(given as readonly Child[]) as never;
      }
      return given as never;
    };

    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as FieldState;
      const label = renderPart(handle as never, "label", { key: "label" }, [labelContent(state) as never]);
      const description = renderPart(handle as never, "description", { key: "description" },
        state.hint === "" ? undefined : state.hint);
      const error = renderPart(handle as never, "error", { key: "error" },
        state.error === "" ? undefined : state.error);
      const legend = renderPart(handle as never, "legend", { key: "legend" }, state.label);
      const group = renderPart(handle as never, "group", { key: "group" }, renderChildren(props.items) as never);
      const set = renderPart(handle as never, "set", { key: "set" }, [
        h(Fragment, null, [
          legend,
          group,
          shown(state, state.hint) ? description : null,
          shown(state, state.error) ? error : null,
        ] as never),
      ]);

      const slotContent = slots.default?.();
      const content = state.set === true
        ? set
        : h(Fragment, null, [
            shown(state, state.label) ? label : null,
            slotContent as never,
            shown(state, state.hint) ? description : null,
            shown(state, state.error) ? error : null,
          ] as never);

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [content as never]);
    };
  },
});

/** Props for `Field`. */
export type FieldProps = InstanceType<typeof Field>["$props"];
