// The Vue adapter for `ScrollArea` on the headless path: the primitive owns
// the overflow machine; the channel measures the viewport, tracks and thumbs;
// a ResizeObserver re-syncs on box changes. Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent, ref, watchPostEffect, onBeforeUnmount } from "vue";
import { scrollAreaPrimitive } from "@ui-kit/core/primitives/scroll-area";
import { createScrollAreaChannel } from "@ui-kit/dom";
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
    const api = handle.api as {
      attach(channel: unknown): void;
      sync(): void;
    };

    const viewportNode = ref<HTMLElement | null>(null);
    const trackNodes: Record<string, HTMLElement | null> = { x: null, y: null };
    const thumbNodes: Record<string, HTMLElement | null> = { x: null, y: null };
    const channel = createScrollAreaChannel({
      viewport: () => viewportNode.value,
      track: (axis: "x" | "y") => trackNodes[axis] ?? null,
      thumb: (axis: "x" | "y") => thumbNodes[axis] ?? null,
    });

    let observer: ResizeObserver | null = null;
    watchPostEffect((onCleanup) => {
      api.attach(channel);
      const node = viewportNode.value;
      if (node !== null) {
        api.sync();
        if (typeof ResizeObserver !== "undefined" && observer === null) {
          observer = new ResizeObserver(() => {
            api.sync();
          });
          observer.observe(node);
        }
      }
      onCleanup(() => {
        observer?.disconnect();
        observer = null;
      });
    });
    onBeforeUnmount(() => {
      observer?.disconnect();
      observer = null;
      api.attach(null);
    });

    return () => {
      void handle.revision.value;
      const content = renderPart(handle as never, "content", { key: "content" }, slots.default?.() as never);
      const viewport = renderPart(handle as never, "viewport", {
        key: "viewport",
        ref: (node: unknown) => {
          viewportNode.value = node instanceof HTMLElement ? node : null;
        },
      }, [content]);
      const thumbX = renderPart(handle as never, "thumb", {
        key: "thumb-x",
        ref: (node: unknown) => {
          thumbNodes.x = node instanceof HTMLElement ? node : null;
        },
      }, undefined, { scope: "x" });
      const barX = renderPart(handle as never, "scrollbar", {
        key: "scrollbar-x",
        ref: (node: unknown) => {
          trackNodes.x = node instanceof HTMLElement ? node : null;
        },
      }, [thumbX], { scope: "x" });
      const thumbY = renderPart(handle as never, "thumb", {
        key: "thumb-y",
        ref: (node: unknown) => {
          thumbNodes.y = node instanceof HTMLElement ? node : null;
        },
      }, undefined, { scope: "y" });
      const barY = renderPart(handle as never, "scrollbar", {
        key: "scrollbar-y",
        ref: (node: unknown) => {
          trackNodes.y = node instanceof HTMLElement ? node : null;
        },
      }, [thumbY], { scope: "y" });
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
