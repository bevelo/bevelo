// The Vue adapter for `VirtualList`: the primitive owns
// the window machine; the core binding measures the scroller; Vue owns the
// rows. Rows render through the host's `renderRow` prop (a function of the
// item index) or fall back to the index itself. The component exposes `api`
// (`scrollToIndex`, `visibleRange`) through a template ref.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { VNodeChild } from "vue";
import { virtualListPrimitive } from "@bevelo/core/primitives/virtual-list";
import type { VirtualListAlign, VirtualListVisibleRange } from "@bevelo/core/primitives/virtual-list";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(virtualListPrimitive);

/** The api a template ref reaches as `api`: DOM effects happen here, not in core. */
export type VirtualListApi = {
  /** Scrolls so `index` sits at the start, centre or end of the viewport. */
  scrollToIndex(index: number, align?: VirtualListAlign): void;
  /** The window on screen right now. */
  visibleRange(): VirtualListVisibleRange;
};

export const VirtualList = defineComponent({
  name: "VirtualList",
  inheritAttrs: false,
  props: {
    ...schema.props,
    count: { type: Number, required: false },
    estimateSize: { type: [Number, Function], required: false },
    overscan: { type: Number, required: false },
    horizontal: { type: Boolean, required: false },
    label: { type: String, required: false },
    renderRow: { type: Function, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(virtualListPrimitive, schema.bind(props));
    const api: VirtualListApi = {
      scrollToIndex: (index, align) => {
        handle.api.scrollToIndex(index, align);
      },
      visibleRange: () => handle.api.visibleRange(),
    };
    expose({ api });
    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as Record<string, unknown>;
      const start = Number(state["start"] ?? 0);
      const end = Number(state["end"] ?? 0);
      const renderRow = props.renderRow as ((index: number) => unknown) | undefined;

      const rows: VNodeChild[] = [];
      for (let index = start; index < end; index += 1) {
        rows.push(
          renderPart(
            handle,
            "row",
            { key: "row:" + String(index) },
            renderRow !== undefined ? (renderRow(index) as never) : String(index),
            { index },
          ),
        );
      }

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [
        h(Fragment, null, [
          ...(rows),
          renderPart(handle, "spacer", { key: "spacer" }),
          renderPart(handle, "empty", { key: "empty" }),
        ]),
      ]);
    };
  },
});

/** Props for `VirtualList`. */
export type VirtualListProps = InstanceType<typeof VirtualList>["$props"];
