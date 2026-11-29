// The Vue adapter for `Checkbox` on the headless path: the primitive owns the
// checked/indeterminate machine and the form carrier; Vue owns the elements.
// The button shape renders the mark inside the control alone; the native shape
// carries the hidden input beside it, and a labelled checkbox wraps both in
// the label row.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { checkboxPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@ui-kit/core";

export const Checkbox = defineComponent({
  name: "Checkbox",
  inheritAttrs: false,
  props: {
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
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(checkboxPrimitive, () => ({
      checked: props.checked,
      defaultChecked: props.defaultChecked,
      indeterminate: props.indeterminate,
      disabled: props.disabled,
      readOnly: props.readOnly,
      invalid: props.invalid,
      required: props.required,
      name: props.name,
      value: props.value,
      form: props.form,
      label: props.label,
      renderAsButton: props.renderAsButton,
      indicator: props.indicator !== undefined,
      onChange: attrs["onChange"],
      onCheckedChange: attrs["onCheckedChange"],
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
      const markElement = renderPart(handle as never, "indicator", { key: "indicator" }, mark as never);
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onCheckedChange") continue;
        host[key] = value;
      }
      const control = renderPart(
        handle as never,
        asButton ? "control" : "root",
        host,
        asButton ? [markElement] : [hiddenInputPart(handle as never, "input"), markElement],
      );
      if (state.labelled !== true) {
        return control;
      }
      const text = renderPart(handle as never, "label-text", { key: "label-text" }, props.label);
      return renderPart(handle as never, "label", { key: "label" }, [control, text]);
    };
  },
});

/** Props for `Checkbox`. */
export type CheckboxProps = InstanceType<typeof Checkbox>["$props"];
