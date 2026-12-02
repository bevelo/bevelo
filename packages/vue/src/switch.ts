// The Vue adapter for `Switch`: the primitive owns the
// checked machine, the roving attributes and the form carrier; Vue owns the
// elements. Labelled switches wrap the control in the label part, as the React
// one does.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { switchPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";
import { vueOptions } from "./options";

const schema = vueOptions(switchPrimitive, {
  modelValue: ["checked", "onChange"],
  checked: ["checked", "onChange"],
});

export const Switch = defineComponent({
  name: "Switch",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
    /** Makes the form carrier required, so an unchecked switch blocks submission. */
    required: { type: Boolean, default: false },
    indicator: { type: [Array, String, Object], required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(switchPrimitive, schema.bind(props, () => ({
      indicator: props.indicator !== undefined,
    })));
    expose({ api: handle.api });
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
      const thumb = renderPart(handle, "thumb", { key: "thumb" }, mark as never);
      const input = hiddenInputPart(handle, "input", undefined, props.required ? { required: true } : undefined);
      const host: Record<string, unknown> = { ...attrs };
      const control = renderPart(handle, "root", host, [thumb, input]);
      if (state.labelled !== true) {
        return control;
      }
      const text = renderPart(handle, "label-text", { key: "label-text" }, props.label);
      return renderPart(handle, "label", { key: "label" }, [text, control]);
    };
  },
});

/** Props for `Switch`. */
export type SwitchProps = InstanceType<typeof Switch>["$props"];
