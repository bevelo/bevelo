// The Vue adapter for `Waterfall` on the headless path: the primitive owns the
// placement machine; the channel measures the container; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent, ref, watchPostEffect, onBeforeUnmount } from "vue";
import { waterfallPrimitive } from "@ui-kit/core/primitives/waterfall";
import type { WaterfallPlacement } from "@ui-kit/core/primitives/waterfall";
import { createWaterfallChannel } from "@ui-kit/dom";
import { usePrimitive, renderPart } from "./headless";

const NO_ITEMS: readonly never[] = [];

export const Waterfall = defineComponent({
  name: "Waterfall",
  inheritAttrs: false,
  props: {
    items: { type: Array, required: false },
    columns: { type: Number, required: false },
    gap: { type: Number, required: false },
    height: { type: Number, required: false },
    label: { type: String, required: false },
    scheduler: { type: Object, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(waterfallPrimitive, () => ({
      items: props.items ?? NO_ITEMS,
      columns: props.columns ?? 2,
      gap: props.gap ?? 8,
      height: props.height ?? 0,
      label: props.label ?? "",
      onVisibleChange: attrs["onVisibleChange"],
      scheduler: props.scheduler,
    }));
    const api = handle.api as {
      attach(channel: unknown): void;
      placements(): readonly WaterfallPlacement[];
    };

    const containerNode = ref<HTMLElement | null>(null);
    const channel = createWaterfallChannel(() => containerNode.value);
    watchPostEffect(() => {
      api.attach(channel);
    });
    onBeforeUnmount(() => {
      api.attach(null);
    });

    return () => {
      void handle.revision.value;
      const placements = api.placements();
      const host: Record<string, unknown> = {
        ref: (node: unknown) => {
          containerNode.value = node instanceof HTMLElement ? node : null;
        },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onVisibleChange" || key === "ref") continue;
        host[key] = value;
      }
      const items: unknown[] = [];
      const slotNodes = slots.default?.() ?? [];
      for (let position = 0; position < placements.length; position += 1) {
        const placement = placements[position];
        if (placement === undefined) {
          continue;
        }
        items.push(
          renderPart(
            handle as never,
            "item",
            { key: placement.id },
            slotNodes[position] !== undefined ? [slotNodes[position] as never] : undefined,
            { index: position },
          ),
        );
      }
      items.push(renderPart(handle as never, "spacer", { key: "spacer" }));
      return renderPart(handle as never, "root", host, items as never);
    };
  },
});

/** Props for `Waterfall`. */
export type WaterfallProps = InstanceType<typeof Waterfall>["$props"];
