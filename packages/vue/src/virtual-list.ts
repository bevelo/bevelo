// The Vue adapter for `VirtualList` on the headless path: the primitive owns
// the window machine; the core binding measures the scroller; Vue owns the
// rows. Rows render through the host's `renderRow` prop (a function of the
// item index) or fall back to the index itself.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, watchPostEffect, onBeforeUnmount } from "vue";
import type { PrimitiveVirtualListOptions } from "@ui-kit/core/primitives/virtual-list";
import { virtualListPrimitive } from "@ui-kit/core/primitives/virtual-list";
import { createVirtualListBinding } from "@ui-kit/core/bindings/virtual-list";
import { usePrimitive, renderPart } from "./headless";

export const VirtualList = defineComponent({
  name: "VirtualList",
  inheritAttrs: false,
  props: {
    count: { type: Number, required: false },
    estimateSize: { type: [Number, Function], required: false },
    overscan: { type: Number, required: false },
    horizontal: { type: Boolean, required: false },
    label: { type: String, required: false },
    renderRow: { type: Function, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(virtualListPrimitive, () => ({
      count: props.count,
      estimateSize: props.estimateSize,
      overscan: props.overscan,
      horizontal: props.horizontal,
      label: props.label,
      onScroll: attrs["onScroll"],
    }));
    const binding = createVirtualListBinding(
      handle.api as never,
      () => (handle.instance as unknown as { options(): PrimitiveVirtualListOptions }).options(),
    );
    watchPostEffect(() => {
      binding.measure();
    });
    onBeforeUnmount(() => {
      binding.dispose();
    });

    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as Record<string, unknown>;
      const start = Number(state["start"] ?? 0);
      const end = Number(state["end"] ?? 0);
      const renderRow = props.renderRow as ((index: number) => unknown) | undefined;

      const rows: unknown[] = [];
      for (let index = start; index < end; index += 1) {
        rows.push(
          renderPart(
            handle as never,
            "row",
            { key: "row:" + String(index) },
            renderRow !== undefined ? (renderRow(index) as never) : String(index),
            { index },
          ),
        );
      }

      const host: Record<string, unknown> = {
        ref: (node: unknown) => {
          binding.attach(node);
        },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onScroll" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [
          ...(rows as never[]),
          renderPart(handle as never, "spacer", { key: "spacer" }),
          renderPart(handle as never, "empty", { key: "empty" }),
        ]),
      ]);
    };
  },
});

/** Props for `VirtualList`. */
export type VirtualListProps = InstanceType<typeof VirtualList>["$props"];
