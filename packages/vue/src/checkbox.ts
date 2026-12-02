// The Vue adapter for `Checkbox`: the primitive owns the
// checked/indeterminate machine and the form carrier; Vue owns the elements.
// The button shape renders the mark inside the control alone; the native shape
// carries the hidden input beside it, and a labelled checkbox wraps both in
// the label row.
//
// @stable — follows semver.

import { defineComponent, inject } from "vue";
import { checkboxGroupScopeKey } from "./checkbox-group";
import { checkboxPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";
import { vueOptions } from "./options";

const schema = vueOptions(checkboxPrimitive, {
  modelValue: ["checked", "onChange"],
  checked: ["checked", "onChange"],
});

export const Checkbox = defineComponent({
  name: "Checkbox",
  inheritAttrs: false,
  props: {
    ...schema.props,
    checked: { type: Boolean, required: false, default: undefined },
    defaultChecked: { type: Boolean, required: false, default: undefined },
    indeterminate: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    invalid: { type: Boolean, default: false },
    required: { type: Boolean, default: false },
    name: { type: String, default: "" },
    value: { type: String, default: "" },
    form: { type: String, required: false },
    label: { type: String, default: "" },
    renderAsButton: { type: Boolean, default: false },
    indicator: { type: [Array, String, Object], required: false },
    /** Inside a compound `CheckboxGroup`: the select-all box for the group's `allValues`. */
    parent: { type: Boolean, default: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    // Inside a compound group, a box with a `value` (or the `parent` box) takes
    // its state from the group and reports to it.
    const group = inject(checkboxGroupScopeKey, null);
    const inGroup = (): boolean => group !== null && (props.parent || props.value !== "");
    const handle = usePrimitive(checkboxPrimitive, schema.bind(props, () => {
      if (group === null || !inGroup()) return { indicator: props.indicator !== undefined };
      const parentState = props.parent ? group.parentState() : undefined;
      return {
        indicator: props.indicator !== undefined,
        checked: parentState === undefined ? group.isChecked(props.value) : parentState === "checked",
        indeterminate: parentState === "indeterminate",
        disabled: props.disabled || group.disabled(),
        name: props.name !== "" ? props.name : group.name() ?? "",
        onChange: () => (props.parent ? group.toggleAll() : group.toggle(props.value)),
      };
    }));
    return () => {
      const state = handle.instance.get() as { asButton?: boolean; labelled?: boolean };
      const asButton = state.asButton === true;
      let mark = props.indicator as unknown;
      if (isDescriptionList(mark)) {
        mark = descriptionNodes(mark as readonly Child[]);
      }
      if (mark === undefined) {
        const slotContent = slots.default?.();
        mark = slotContent !== undefined && slotContent.length > 0 ? slotContent : undefined;
      }
      const markElement = renderPart(handle, "indicator", { key: "indicator" }, mark as never);
      const host: Record<string, unknown> = { ...attrs };
      const control = renderPart(
        handle,
        asButton ? "control" : "root",
        host,
        asButton ? [markElement] : [hiddenInputPart(handle, "input"), markElement],
      );
      if (state.labelled !== true) {
        return control;
      }
      const text = renderPart(handle, "label-text", { key: "label-text" }, props.label);
      return renderPart(handle, "label", { key: "label" }, [control, text]);
    };
  },
});

/** Props for `Checkbox`. */
export type CheckboxProps = InstanceType<typeof Checkbox>["$props"];
