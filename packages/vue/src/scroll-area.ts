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
      const content = renderPart(handle as never, "content", { key: "content" }, slots.default?.() as never);
      const viewport = renderPart(handle as never, "viewport", { key: "viewport" }, [content]);
      const thumbX = renderPart(handle as never, "thumb", { key: "thumb-x" }, undefined, { scope: "x" });
      const barX = renderPart(handle as never, "scrollbar", { key: "scrollbar-x" }, [thumbX], { scope: "x" });
      const thumbY = renderPart(handle as never, "thumb", { key: "thumb-y" }, undefined, { scope: "y" });
      const barY = renderPart(handle as never, "scrollbar", { key: "scrollbar-y" }, [thumbY], { scope: "y" });
      const corner = renderPart(handle as never, "corner", { key: "corner" });

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onScroll") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [viewport, barX, barY, corner] as never);
    };
  },
});

/** Props for `ScrollArea`. */
export type ScrollAreaProps = InstanceType<typeof ScrollArea>["$props"];
