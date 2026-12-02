// The Vue adapter for `Radio` on the headless path: the primitive owns the
// selection machine and the roving tab stop; Vue owns the elements and focus
// movement. Every slot stays in the child list positionally (null when the
// shape excludes it) so an appearing icon or description never re-creates the
// control, the same contract the React adapter documents.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { radioPrimitive } from "@bevelo/core";
import type { PrimitiveRadioItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";

export const Radio = defineComponent({
  name: "Radio",
  inheritAttrs: false,
  props: {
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
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(radioPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      disabled: props.disabled,
      readOnly: props.readOnly,
      invalid: props.invalid,
      orientation: props.orientation,
      loop: props.loop,
      label: props.label,
      indicator: (props.indicator as readonly Child[]).length > 0,
      items: props.items,
      name: props.name,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));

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
        const text = renderPart(handle, "label-text", { key: "text" }, item.label, address);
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
        hiddenInputPart(handle, "input:" + item.value, { index }),
      );
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [...rows, ...inputs]);
    };
  },
});

/** Props for `Radio`. */
export type RadioProps = InstanceType<typeof Radio>["$props"];
