// The Vue adapter for `Field`: the primitive owns the id
// wiring and the state; Vue owns the caption, hint and error elements. The
// caption carries the required marker hidden from its accessible name; parts
// render while composed or while their text is not empty.
//
// The default slot is scoped: it receives `control`, the attributes that wire
// the host's own control to the field (its id, `aria-describedby`,
// `aria-invalid`, `disabled`, `required`), so `<input v-bind="control">` is
// what React's `FieldControl` renders. Without the slot, `children` is the
// control as a description list. The `label`, `description` and `error`
// slots replace those parts' content. `expose({ api })` hands a template ref
// the field's ids api.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, provide } from "vue";
import type { VNodeChild } from "vue";
import { fieldPrimitive } from "@bevelo/core";
import type { Child, PrimitiveFieldApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { fieldKey } from "./field-context";
import type { FieldHandle } from "./field-context";
import { descriptionNodes, isDescriptionList } from "./describe";
import { vueOptions } from "./options";

const schema = vueOptions(fieldPrimitive);

interface FieldState {
  label: string;
  disabled?: boolean;
  invalid?: boolean;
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
    children: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(fieldPrimitive, schema.bind(props));
    const api = handle.api as unknown as PrimitiveFieldApi;
    expose({ api });
    provide(fieldKey, handle as unknown as FieldHandle);

    /** The attributes that wire the host's control to the field's ids and state. */
    const controlAttrs = (state: FieldState): Record<string, unknown> => ({
      id: api.controlId(),
      "aria-describedby": api.describedBy() || undefined,
      "aria-invalid": state.invalid === true ? "true" : undefined,
      disabled: state.disabled === true ? true : undefined,
      required: state.required === true ? true : undefined,
      "data-slot": "field-control",
      "data-part": "control",
    });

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
      const label = renderPart(handle, "label", { key: "label" },
        [slots.label?.() ?? labelContent(state)]);
      const description = renderPart(handle, "description", { key: "description" },
        slots.description?.() ?? (state.hint === "" ? undefined : state.hint));
      const error = renderPart(handle, "error", { key: "error" },
        slots.error?.() ?? (state.error === "" ? undefined : state.error));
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

      const slotContent = slots.default?.({
        control: controlAttrs(state),
        controlId: api.controlId(),
        labelId: api.labelId(),
        describedBy: api.describedBy(),
      }) ?? renderChildren(props.children);
      const content = state.set === true
        ? set
        : h(Fragment, null, [
            shown(state, state.label) || slots.label !== undefined ? label : null,
            slotContent,
            shown(state, state.hint) || slots.description !== undefined ? description : null,
            shown(state, state.error) || slots.error !== undefined ? error : null,
          ]);

      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [content]);
    };
  },
});

/** Props for `Field`. */
export type FieldProps = InstanceType<typeof Field>["$props"];
