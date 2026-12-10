// The Vue adapter for `Alert`: the primitive owns the
// role, the live region, the dismissal, and every part's attributes; Vue owns
// the elements.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import type { PropType, VNodeChild } from "vue";
import { alertPrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { contentOf, present, slotOrProp } from "./vue-helpers";

const schema = vueOptions(alertPrimitive);

const CLOSE_GLYPH = "\u00d7";

export const Alert = defineComponent({
  name: "Alert",
  inheritAttrs: false,
  props: {
    ...schema.props,
    variant: { type: String, required: false },
    title: { type: String, required: false },
    description: { type: String, required: false },
    leading: { type: [String, Object, Array] as PropType<VNodeChild | readonly Child[]>, required: false },
    dismissible: { type: Boolean, required: false, default: false },
    closeLabel: { type: String, required: false, default: "Dismiss" },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const leadingNode = () => slotOrProp(slots.leading, props.leading);

    const handle = usePrimitive(alertPrimitive, schema.bind(props, () => {
      const lead = leadingNode();
      const options: Record<string, unknown> = {
        dismissible: props.dismissible === true,
        closeLabel: props.closeLabel ?? "Dismiss",
      };
      if (props.variant !== undefined) options["variant"] = props.variant;
      if (props.title !== undefined) options["title"] = props.title;
      if (props.description !== undefined) options["description"] = props.description;
      if (present(lead)) options["leading"] = [lead];
      return options;
    }));

    const defaults = alertPrimitive.defaults;

    return () => {
      void handle.revision.value;
      const lead = leadingNode();
      const headingText = props.title ?? defaults.title ?? "";
      const sentenceText = props.description ?? defaults.description ?? "";
      const children: VNodeChild[] = [];
      if (present(lead)) {
        children.push(renderPart(handle, "icon", { key: "icon" }, contentOf(lead)));
      }
      if (headingText !== "") {
        children.push(renderPart(handle, "title", { key: "title" }, headingText));
      }
      if (sentenceText !== "") {
        children.push(renderPart(handle, "description", { key: "description" }, sentenceText));
      }
      children.push(renderPart(handle, "content", { key: "content" }, slots.default?.()));
      if (props.dismissible === true) {
        children.push(
          renderPart(
            handle,
            "close",
            { key: "close" },
            h("span", { "aria-hidden": "true" }, CLOSE_GLYPH),
          ),
        );
      }
      return renderPart(handle, "root", { ...attrs }, children);
    };
  },
});

/** Props for `Alert`. */
export type AlertProps = InstanceType<typeof Alert>["$props"];
