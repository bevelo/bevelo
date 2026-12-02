// The Vue adapter for `Skeleton` on the headless path: the primitive owns the
// shape and the pulse; Vue owns the elements. Text shape renders one line part
// per line, addressed by index.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { skeletonPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const Skeleton = defineComponent({
  name: "Skeleton",
  inheritAttrs: false,
  props: {
    shape: { type: String, required: false },
    lines: { type: Number, required: false },
    width: { type: [Number, String], required: false },
    height: { type: [Number, String], required: false },
    animated: { type: Boolean, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(skeletonPrimitive, () => ({
      shape: props.shape,
      lines: props.lines,
      width: props.width,
      height: props.height,
      animated: props.animated,
    }));
    return () => {
      const state = handle.state as { shape?: string; lines?: number };
      const count = state.shape === "text" ? (state.lines ?? 1) : 1;
      const children = [];
      if (count > 1) {
        for (let index = 0; index < count; index += 1) {
          children.push(renderPart(handle as never, "line", { key: "line-" + String(index) }, undefined, { index }));
        }
      }
      return renderPart(handle as never, "root", { ...attrs }, children.length === 0 ? undefined : (children as never));
    };
  },
});

/** Props for `Skeleton`. */
export type SkeletonProps = InstanceType<typeof Skeleton>["$props"];
