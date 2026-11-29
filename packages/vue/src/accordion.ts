// The Vue adapter for `Accordion` on the headless path: the primitive owns the
// open machine and the roving tab stop; Vue owns the elements and the focus
// movement the primitive cannot perform. The host's keydown chains after the
// primitive's, so a prevented default means the tab stop already moved, and the
// wrapper focuses the matching trigger — the same contract the React adapter
// documents.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { accordionPrimitive } from "@ui-kit/core";
import type { PrimitiveAccordionItem as AccordionItem } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";

export const Accordion = defineComponent({
  name: "Accordion",
  inheritAttrs: false,
  props: {
    value: { type: [String, Array], required: false },
    defaultValue: { type: [String, Array], required: false },
    type: { type: String, default: "single" },
    collapsible: { type: Boolean, default: true },
    disabled: { type: Boolean, default: false },
    headingLevel: { type: Number, default: 3 },
    keepMounted: { type: Boolean, default: false },
    items: { type: Array, default: () => [] },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(accordionPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      type: props.type,
      collapsible: props.collapsible,
      disabled: props.disabled,
      headingLevel: props.headingLevel,
      keepMounted: props.keepMounted,
      items: props.items,
      id: props.id,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));

    return () => {
      const rows = (props.items as readonly AccordionItem[]).map((item, index) => {
        const address = { index };
        const trigger = renderPart(
          handle as never,
          "trigger",
          { key: "trigger" },
          item.label,
          address,
        );
        const header = renderPart(handle as never, "header", { key: "header" }, [trigger], address);
        const content = item.content === undefined ? undefined : descriptionNodes(item.content);
        const panel = renderPart(handle as never, "panel", { key: "panel" }, content as never, address);
        return renderPart(
          handle as never,
          "item",
          { key: item.value },
          [header, panel],
          address,
        );
      });
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, rows as never);
    };
  },
});

/** Props for `Accordion`. */
export type AccordionProps = InstanceType<typeof Accordion>["$props"];
