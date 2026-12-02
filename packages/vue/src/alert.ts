// The Vue adapter for `Alert` on the headless path: the primitive owns the
// role, the live region, the dismissal, and every part's attributes; Vue owns
// the elements.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h } from "vue";
import { alertPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

function present(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== false && value !== "";
}

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

const ALERT_STRIP = ["onDismiss"] as const;
const CLOSE_GLYPH = "\u00d7";

export const Alert = defineComponent({
  name: "Alert",
  inheritAttrs: false,
  props: {
    variant: { type: String, required: false },
    title: { type: String, required: false },
    description: { type: String, required: false },
    leading: { type: [String, Object, Array], required: false },
    dismissible: { type: Boolean, required: false, default: false },
    closeLabel: { type: String, required: false, default: "Dismiss" },
  },
  setup(props, { attrs, slots }) {
    const leadingNode = () => {
      const slotted = slots.leading?.();
      if (slotted !== undefined && slotted.length > 0) return slotted;
      return props.leading;
    };

    const handle = usePrimitive(alertPrimitive, () => {
      const lead = leadingNode();
      const options: Record<string, unknown> = {
        dismissible: props.dismissible === true,
        closeLabel: props.closeLabel ?? "Dismiss",
      };
      if (props.variant !== undefined) options["variant"] = props.variant;
      if (props.title !== undefined) options["title"] = props.title;
      if (props.description !== undefined) options["description"] = props.description;
      if (present(lead)) options["leading"] = [lead];
      if (attrs["onDismiss"] !== undefined) options["onDismiss"] = attrs["onDismiss"];
      return options;
    });

    const defaults = alertPrimitive.defaults;

    return () => {
      void handle.revision.value;
      const lead = leadingNode();
      const headingText = props.title ?? defaults.title ?? "";
      const sentenceText = props.description ?? defaults.description ?? "";
      const children: unknown[] = [];
      if (present(lead)) {
        children.push(renderPart(handle as never, "icon", { key: "icon" }, lead as never));
      }
      if (headingText !== "") {
        children.push(renderPart(handle as never, "title", { key: "title" }, headingText));
      }
      if (sentenceText !== "") {
        children.push(renderPart(handle as never, "description", { key: "description" }, sentenceText));
      }
      children.push(renderPart(handle as never, "content", { key: "content" }, slots.default?.() as never));
      if (props.dismissible === true) {
        children.push(
          renderPart(
            handle as never,
            "close",
            { key: "close" },
            h("span", { "aria-hidden": "true" }, CLOSE_GLYPH) as never,
          ),
        );
      }
      return renderPart(handle as never, "root", stripOwnedAttrs(attrs, ALERT_STRIP), children as never);
    };
  },
});

/** Props for `Alert`. */
export type AlertProps = InstanceType<typeof Alert>["$props"];
