// The Vue adapter for `Timeline`: the primitive owns the
// item semantics; Vue owns the elements. Every part stays in the child list
// positionally so an appearing description never re-creates the row.
//
// @stable — follows semver.

import { defineComponent, getCurrentInstance } from "vue";
import { timelinePrimitive } from "@bevelo/core";
import type { TimelineItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import { vueOptions } from "./options";

const schema = vueOptions(timelinePrimitive);

/** The imperative half of a `Timeline`. */
export interface TimelineController {
  /** Focuses an event by position, or by its item `id` (or a composed row's `data-value`). */
  focus(target: number | string): void;
}

/** Focuses one event row inside `root`, making it focusable from script first. */
function focusRow(root: Element | null | undefined, target: number | string): void {
  if (root === null || root === undefined) return;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-slot="timeline-item"]')];
  const row =
    typeof target === "number"
      ? rows[target]
      : rows.find((el) => el.dataset["id"] === target || el.dataset["value"] === target);
  if (row === undefined) return;
  row.setAttribute("tabindex", "-1");
  row.focus();
}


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
    /** Marks the list as a feed (`role="feed"`) for a stream that grows. */
    feed: { type: Boolean, default: false },
    /** Marks feed updates in progress (`aria-busy`); absent leaves it unset. */
    busy: { type: Boolean, required: false, default: undefined },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(timelinePrimitive, schema.bind(props));
    const instance = getCurrentInstance();
    const api: TimelineController = {
      focus: (target) => focusRow(instance?.proxy?.$el as Element | undefined, target),
    };
    expose({ api });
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
      return renderPart(handle, "root", {
        ...(props.feed ? { role: "feed" } : {}),
        ...(props.busy === undefined ? {} : { "aria-busy": props.busy ? "true" : "false" }),
        ...attrs,
      }, rows);
    };
  },
});

/** Props for `Timeline`. */
export type TimelineProps = InstanceType<typeof Timeline>["$props"];
