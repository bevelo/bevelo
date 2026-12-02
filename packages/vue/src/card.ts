// The Vue adapter for `Card` on the headless path: the primitive owns the
// surface and heading relationship; Vue places the title, description, action,
// body content, and footer.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h } from "vue";
import { cardPrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePrimitive, renderPart } from "./headless";

function contentOf(value: unknown): unknown {
  if (value === undefined) return undefined;
  return isDescriptionList(value) ? descriptionNodes(value as readonly Child[]) : value;
}

export const Card = defineComponent({
  name: "Card",
  inheritAttrs: false,
  props: {
    title: { type: String, required: false },
    description: { type: String, required: false },
    size: { type: String, required: false },
    action: { type: [String, Object, Array], required: false },
    footer: { type: [String, Object, Array], required: false },
  },
  setup(props, { attrs, slots }) {
    const actionValue = () => {
      const slotted = slots.action?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.action;
    };
    const footerValue = () => {
      const slotted = slots.footer?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.footer;
    };

    const handle = usePrimitive(cardPrimitive, () => {
      const options: Record<string, unknown> = {};
      const action = actionValue();
      const footer = footerValue();
      if (props.title !== undefined) options["title"] = props.title;
      if (props.description !== undefined) options["description"] = props.description;
      if (props.size !== undefined) options["size"] = props.size;
      if (action !== undefined) options["action"] = action;
      if (footer !== undefined) options["footer"] = footer;
      return options;
    });

    return () => {
      void handle.revision.value;
      const title = renderPart(handle as never, "title", { key: "title" }, props.title);
      const description = renderPart(handle as never, "description", { key: "description" }, props.description);
      const action = renderPart(handle as never, "action", { key: "action" }, contentOf(actionValue()) as never);
      const header = renderPart(handle as never, "header", { key: "header" }, [title, description, action] as never);
      const body = h("div", { key: "body", "data-slot": "content" }, slots.default?.());
      const content = renderPart(handle as never, "content", { key: "content" }, body);
      const footer = renderPart(handle as never, "footer", { key: "footer" }, contentOf(footerValue()) as never);
      return renderPart(handle as never, "root", { ...attrs }, [header, content, footer] as never);
    };
  },
});

export {
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardRoot,
  CardTitle,
} from "./card-parts";

/** Props for `Card`. */
export type CardProps = InstanceType<typeof Card>["$props"];
