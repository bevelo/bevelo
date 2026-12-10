// The Vue adapter for `EmptyState`: renders the empty
// state's icon, title, host content, description, and action regions.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { PropType, VNodeChild } from "vue";
import { emptyStatePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { contentOf, present, slotOrProp } from "./vue-helpers";

const schema = vueOptions(emptyStatePrimitive);

export const EmptyState = defineComponent({
  name: "EmptyState",
  inheritAttrs: false,
  props: {
    ...schema.props,
    title: { type: String, required: false },
    description: { type: String, required: false },
    headingLevel: { type: Number, required: false },
    icon: { type: [String, Object, Array] as PropType<VNodeChild | readonly Child[]>, required: false },
    action: { type: [String, Object, Array] as PropType<VNodeChild | readonly Child[]>, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const iconValue = () => slotOrProp(slots.icon, props.icon);
    const actionValue = () => slotOrProp(slots.action, props.action);

    const handle = usePrimitive(emptyStatePrimitive, schema.bind(props, () => {
      const icon = iconValue();
      const action = actionValue();
      const options: Record<string, unknown> = {};
      if (props.title !== undefined) options["title"] = props.title;
      if (props.description !== undefined) options["description"] = props.description;
      if (props.headingLevel !== undefined) options["headingLevel"] = props.headingLevel;
      if (present(icon)) options["icon"] = [icon];
      if (present(action)) options["action"] = [action];
      return options;
    }));

    const defaults = emptyStatePrimitive.defaults;

    return () => {
      void handle.revision.value;
      const icon = iconValue();
      const action = actionValue();
      const headingText = props.title ?? defaults.title ?? "";
      const sentenceText = props.description ?? defaults.description ?? "";
      const children: VNodeChild[] = [];
      if (present(icon)) {
        children.push(renderPart(handle, "icon", { key: "icon" }, contentOf(icon)));
      }
      if (headingText !== "") {
        children.push(renderPart(handle, "title", { key: "title" }, headingText));
      }
      children.push(renderPart(handle, "content", { key: "content" }, slots.default?.()));
      if (sentenceText !== "") {
        children.push(renderPart(handle, "description", { key: "description" }, sentenceText));
      }
      if (present(action)) {
        children.push(renderPart(handle, "action", { key: "action" }, contentOf(action)));
      }
      return renderPart(handle, "root", { ...attrs }, children);
    };
  },
});

/** Props for `EmptyState`. */
export type EmptyStateProps = InstanceType<typeof EmptyState>["$props"];
