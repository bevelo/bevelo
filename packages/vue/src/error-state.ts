// The Vue adapter for `ErrorState` on the headless path: renders the assertive
// alert status, optional icon, title, host content, description, retry button,
// and additional action controls.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h, Fragment } from "vue";
import type { VNodeChild } from "vue";
import { errorStatePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(errorStatePrimitive);

function present(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== false && value !== "";
}

function contentOf(value: unknown): VNodeChild {
  if (value === undefined) return undefined;
  return isDescriptionList(value) ? descriptionNodes(value as readonly Child[]) : (value as VNodeChild);
}

export const ErrorState = defineComponent({
  name: "ErrorState",
  inheritAttrs: false,
  props: {
    ...schema.props,
    title: { type: String, required: false },
    description: { type: String, required: false },
    headingLevel: { type: Number, required: false },
    icon: { type: [String, Object, Array], required: false },
    retryLabel: { type: String, required: false },
    action: { type: [String, Object, Array], required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const iconValue = () => {
      const slotted = slots.icon?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.icon;
    };
    const actionValue = () => {
      const slotted = slots.action?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.action;
    };

    const handle = usePrimitive(errorStatePrimitive, schema.bind(props, () => {
      const icon = iconValue();
      const action = actionValue();
      const options: Record<string, unknown> = {};
      if (props.title !== undefined) options["title"] = props.title;
      if (props.description !== undefined) options["description"] = props.description;
      if (props.headingLevel !== undefined) options["headingLevel"] = props.headingLevel;
      if (present(icon)) options["icon"] = [icon];
      if (props.retryLabel !== undefined) options["retryLabel"] = props.retryLabel;
      if (present(action)) options["action"] = [action];
      return options;
    }));

    const defaults = errorStatePrimitive.defaults;

    return () => {
      void handle.revision.value;
      const icon = iconValue();
      const action = actionValue();
      const headingText = props.title ?? defaults.title ?? "";
      const sentenceText = props.description ?? defaults.description ?? "";
      const retryText = props.retryLabel ?? defaults.retryLabel ?? "";
      const showRetry = handle.instance.options().onRetry !== undefined;
      const showAction = showRetry || present(action);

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
      if (showAction) {
        const retryPart = showRetry
          ? renderPart(handle, "retry", { key: "retry" }, retryText)
          : null;
        children.push(
          renderPart(
            handle,
            "action",
            { key: "action" },
            h(Fragment, null, [retryPart, contentOf(action)]),
          ),
        );
      }
      return renderPart(handle, "root", { ...attrs }, children);
    };
  },
});

/** Props for `ErrorState`. */
export type ErrorStateProps = InstanceType<typeof ErrorState>["$props"];
