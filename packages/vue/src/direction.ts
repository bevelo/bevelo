// The Vue adapter for `Direction` on the headless path: writes the inherited
// `dir` attribute onto the wrapper element so portals and descendants can read it.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent } from "vue";
import { directionPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const Direction = defineComponent({
  name: "Direction",
  inheritAttrs: false,
  props: {
    direction: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(directionPrimitive, () =>
      props.direction === undefined ? {} : { direction: props.direction },
    );

    return () => {
      void handle.revision.value;
      const content = renderPart(handle, "content", { key: "content" }, slots.default?.());
      return renderPart(handle, "root", { ...attrs }, content);
    };
  },
});

/** Props for `Direction`. */
export type DirectionProps = InstanceType<typeof Direction>["$props"];
