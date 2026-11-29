// The Vue adapter for `Switch` on the headless path: the primitive owns the
// checked machine, the roving attributes and the form carrier; Vue owns the
// elements. Labelled switches wrap the control in the label part, as the React
// one does.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { switchPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@ui-kit/core";

export const Switch = defineComponent({
  name: "Switch",
  inheritAttrs: false,
  props: {
    checked: { type: Boolean, required: false, default: undefined },
    defaultChecked: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    invalid: { type: Boolean, default: false },
    label: { type: String, default: "" },
    ariaLabel: { type: String, default: "" },
    labelledBy: { type: String, default: "" },
    name: { type: String, default: "" },
    value: { type: String, default: "" },
    form: { type: String, required: false },
    indicator: { type: [Array, String, Object], required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(switchPrimitive, () => ({
      checked: props.checked,
      defaultChecked: props.defaultChecked,
      disabled: props.disabled,
      readOnly: props.readOnly,
      invalid: props.invalid,
      label: props.label,
      ariaLabel: props.ariaLabel,
      labelledBy: props.labelledBy,
      name: props.name,
      value: props.value,
      form: props.form,
      indicator: props.indicator !== undefined,
      onChange: attrs["onChange"],
      onCheckedChange: attrs["onCheckedChange"],
    }));
    return () => {
      const state = handle.state as { labelled?: boolean };
      // The mark is a description channel when it is a Child list, markup
      // otherwise; slot children are the mark when no indicator is given.
      let mark = props.indicator as unknown;
      if (isDescriptionList(mark)) {
        mark = descriptionNodes(mark as readonly Child[]);
      }
      if (mark === undefined) {
        const slotContent = slots.default?.();
        mark = slotContent !== undefined && slotContent.length > 0 ? slotContent : undefined;
      }
      const thumb = renderPart(handle as never, "thumb", { key: "thumb" }, mark as never);
      const input = hiddenInputPart(handle as never, "input");
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onCheckedChange") continue;
        host[key] = value;
      }
      const control = renderPart(handle as never, "root", host, [thumb, input]);
      if (state.labelled !== true) {
        return control;
      }
      const text = renderPart(handle as never, "label-text", { key: "label-text" }, props.label);
      return renderPart(handle as never, "label", { key: "label" }, [text, control]);
    };
  },
});

/** Props for `Switch`. */
export type SwitchProps = InstanceType<typeof Switch>["$props"];
