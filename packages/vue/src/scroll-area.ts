// The Vue adapter for `ScrollArea`: the primitive owns
// the overflow machine; the channel measures the viewport, tracks and thumbs;
// a ResizeObserver re-syncs on box changes. Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { scrollAreaPrimitive } from "@bevelo/core/primitives/scroll-area";
import type { PrimitiveScrollAreaApi } from "@bevelo/core/primitives/scroll-area";
import { scrollAreaControllerMethods } from "@bevelo/core";
import type { ScrollAreaControllerMethods, ScrollAreaExtent } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(scrollAreaPrimitive);

/** The imperative half of a `ScrollArea`: the primitive's api plus the edge answers and `scrollToStart`. */
export type ScrollAreaApi = PrimitiveScrollAreaApi & ScrollAreaControllerMethods;


export const ScrollArea = defineComponent({
  name: "ScrollArea",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, required: false },
    type: { type: String, required: false },
    scrollHideDelay: { type: Number, required: false },
    dir: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(scrollAreaPrimitive, schema.bind(props));
    const raw = handle.api as unknown as PrimitiveScrollAreaApi;
    const api: ScrollAreaApi = Object.create(
      raw,
      Object.getOwnPropertyDescriptors(scrollAreaControllerMethods(raw, () => handle.state as unknown as ScrollAreaExtent)),
    ) as ScrollAreaApi;
    expose({ api });

    return () => {
      void handle.revision.value;
      const content = renderPart(handle, "content", { key: "content" }, slots.default?.());
      const viewport = renderPart(handle, "viewport", { key: "viewport" }, [content]);
      const thumbX = renderPart(handle, "thumb", { key: "thumb-x" }, undefined, { scope: "x" });
      const barX = renderPart(handle, "scrollbar", { key: "scrollbar-x" }, [thumbX], { scope: "x" });
      const thumbY = renderPart(handle, "thumb", { key: "thumb-y" }, undefined, { scope: "y" });
      const barY = renderPart(handle, "scrollbar", { key: "scrollbar-y" }, [thumbY], { scope: "y" });
      const corner = renderPart(handle, "corner", { key: "corner" });

      const host: Record<string, unknown> = {
        ...(typeof props.type === "string" ? { "data-type": props.type } : {}),
        ...(typeof props.dir === "string" ? { dir: props.dir } : {}),
        ...attrs,
      };
      return renderPart(handle, "root", host, [viewport, barX, barY, corner]);
    };
  },
});

/** Props for `ScrollArea`. */
export type ScrollAreaProps = InstanceType<typeof ScrollArea>["$props"];
