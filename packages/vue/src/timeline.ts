// The Vue adapter for `Timeline` on the headless path: the primitive owns the
// item semantics; Vue owns the elements. Every part stays in the child list
// positionally so an appearing description never re-creates the row.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { timelinePrimitive } from "@bevelo/core";
import type { TimelineItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import { vueOptions } from "./options";

const schema = vueOptions(timelinePrimitive);

/** The status word, defaulting to pending, exactly as the primitive documents. */
function statusWord(status: string | undefined): string {
  return status ?? "pending";
}

export const Timeline = defineComponent({
  name: "Timeline",
  inheritAttrs: false,
  props: {
    ...schema.props,
    items: { type: Array, default: () => [] },
    orientation: { type: String, default: "vertical" },
    label: { type: String, default: "Timeline" },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(timelinePrimitive, schema.bind(props));
    return () => {
      const rows = (props.items as readonly TimelineItem[]).map((item, index) => {
        const address = { index };
        const icon = renderPart(handle, "icon", { key: "icon" }, descriptionNodes(item.icon ?? []), address);
        const connector = renderPart(handle, "connector", { key: "connector" }, undefined, address);
        const title = renderPart(handle, "title", { key: "title" }, item.title, address);
        const status = renderPart(handle, "status", { key: "status" }, statusWord(item.status), address);
        const description = renderPart(handle, "description", { key: "description" }, item.description, address);
        const time = renderPart(handle, "time", { key: "time" }, item.time, address);
        return renderPart(
          handle,
          "item",
          { key: item.id },
          [icon, connector, title, status, description, time],
          address,
        );
      });
      return renderPart(handle, "root", { ...attrs }, rows);
    };
  },
});

/** Props for `Timeline`. */
export type TimelineProps = InstanceType<typeof Timeline>["$props"];
