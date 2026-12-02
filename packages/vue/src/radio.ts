// The Vue adapter for `Radio`: the primitive owns the
// selection machine and the roving tab stop; Vue owns the elements and focus
// movement. Every slot stays in the child list positionally (null when the
// shape excludes it) so an appearing icon or description never re-creates the
// control, the same contract the React adapter documents.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { radioPrimitive } from "@bevelo/core";
import type { PrimitiveRadioApi, PrimitiveRadioItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";
import { vueOptions } from "./options";

const schema = vueOptions(radioPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const Radio = defineComponent({
  name: "Radio",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, required: false },
    invalid: { type: Boolean, required: false },
    orientation: { type: String, required: false },
    loop: { type: Boolean, required: false },
    label: { type: String, required: false },
    indicator: { type: Array, default: () => [] },
    items: { type: Array, default: () => [] },
    name: { type: String, required: false },
    /** The id of a form elsewhere in the page that the hidden radios join. */
    form: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(radioPrimitive, schema.bind(props, () => ({
      indicator: (props.indicator as readonly Child[]).length > 0,
    })));
    const kernel = handle.api as PrimitiveRadioApi;
    expose({
      api: {
      ...kernel,
      setValue: (next: string | null) => kernel.select(next ?? ""),
    },
    });

    return () => {
      const items = props.items as readonly PrimitiveRadioItem[];
      const indicatorContent = isDescriptionList(props.indicator) && (props.indicator as readonly Child[]).length > 0
        ? descriptionNodes(props.indicator as readonly Child[])
        : undefined;
      const rows = items.map((item, index) => {
        const address = { index };
        const mark = renderPart(handle, "indicator", { key: "mark" }, indicatorContent, address);
        const control = renderPart(handle, "radio", { key: "radio" }, [mark], address);
        const icon = renderPart(
          handle,
          "icon",
          { key: "icon" },
          item.icon === undefined || item.icon.length === 0 ? undefined : (descriptionNodes(item.icon)),
          address,
        );
        const text = renderPart(handle, "label-text", { key: "text" }, slots.item?.({ item, index }) ?? item.label, address);
        const description = renderPart(
          handle,
          "description",
          { key: "description" },
          item.description === undefined || item.description === "" ? undefined : item.description,
          address,
        );
        return renderPart(
          handle,
          "label",
          { key: item.value },
          [control, icon, text, description],
          address,
        );
      });
      const inputs = items.map((item, index) =>
        hiddenInputPart(handle, "input:" + item.value, { index }, props.form === undefined ? undefined : { form: props.form }),
      );
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [...rows, ...inputs]);
    };
  },
});

/** Props for `Radio`. */
export type RadioProps = InstanceType<typeof Radio>["$props"];
