// The Vue adapter for `ScrollArea` on the headless path: the primitive owns
// the overflow machine; the channel measures the viewport, tracks and thumbs;
// a ResizeObserver re-syncs on box changes. Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { scrollAreaPrimitive } from "@bevelo/core/primitives/scroll-area";
import { usePrimitive, renderPart } from "./headless";

export const ScrollArea = defineComponent({
  name: "ScrollArea",
  inheritAttrs: false,
  props: {
    label: { type: String, required: false },
    type: { type: String, required: false },
    scrollHideDelay: { type: Number, required: false },
    dir: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(scrollAreaPrimitive, () => ({
      label: props.label,
      type: props.type,
      scrollHideDelay: props.scrollHideDelay,
      dir: props.dir,
      onScroll: attrs["onScroll"],
    }));

    return () => {
      void handle.revision.value;
      const content = renderPart(handle, "content", { key: "content" }, slots.default?.());
      const viewport = renderPart(handle, "viewport", { key: "viewport" }, [content]);
      const thumbX = renderPart(handle, "thumb", { key: "thumb-x" }, undefined, { scope: "x" });
      const barX = renderPart(handle, "scrollbar", { key: "scrollbar-x" }, [thumbX], { scope: "x" });
      const thumbY = renderPart(handle, "thumb", { key: "thumb-y" }, undefined, { scope: "y" });
      const barY = renderPart(handle, "scrollbar", { key: "scrollbar-y" }, [thumbY], { scope: "y" });
      const corner = renderPart(handle, "corner", { key: "corner" });

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onScroll") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [viewport, barX, barY, corner]);
    };
  },
});

/** Props for `ScrollArea`. */
export type ScrollAreaProps = InstanceType<typeof ScrollArea>["$props"];
