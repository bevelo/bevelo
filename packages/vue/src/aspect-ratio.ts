// The Vue adapter for `AspectRatio` on the headless path: the primitive owns the
// frame's attributes and `aspect-ratio` declaration; Vue owns the elements.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent } from "vue";
import { aspectRatioPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const AspectRatio = defineComponent({
  name: "AspectRatio",
  inheritAttrs: false,
  props: {
    ratio: { type: Number, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(aspectRatioPrimitive, () =>
      props.ratio === undefined ? {} : { ratio: props.ratio },
    );

    return () => {
      void handle.revision.value;
      const content = renderPart(handle as never, "content", { key: "content" }, slots.default?.() as never);
      return renderPart(handle as never, "root", { ...attrs }, content);
    };
  },
});

/** Props for `AspectRatio`. */
export type AspectRatioProps = InstanceType<typeof AspectRatio>["$props"];
