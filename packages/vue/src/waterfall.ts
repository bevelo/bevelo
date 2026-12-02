// The Vue adapter for `Waterfall` on the headless path: the primitive owns the
// placement machine; the channel measures the container; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { VNodeChild } from "vue";
import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type { WaterfallPlacement } from "@bevelo/core/primitives/waterfall";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(waterfallPrimitive);

const NO_ITEMS: readonly never[] = [];

export const Waterfall = defineComponent({
  name: "Waterfall",
  inheritAttrs: false,
  props: {
    ...schema.props,
    items: { type: Array, required: false },
    columns: { type: Number, required: false },
    gap: { type: Number, required: false },
    height: { type: Number, required: false },
    label: { type: String, required: false },
    scheduler: { type: Object, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(waterfallPrimitive, schema.bind(props, () => ({
      items: props.items ?? NO_ITEMS,
      columns: props.columns ?? 2,
      gap: props.gap ?? 8,
      height: props.height ?? 0,
      label: props.label ?? "",
    })));
    const api = handle.api as {
      placements(): readonly WaterfallPlacement[];
    };

    return () => {
      void handle.revision.value;
      const placements = api.placements();
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      const items: VNodeChild[] = [];
      const slotNodes = slots.default?.() ?? [];
      for (let position = 0; position < placements.length; position += 1) {
        const placement = placements[position];
        if (placement === undefined) {
          continue;
        }
        items.push(
          renderPart(
            handle,
            "item",
            { key: placement.id },
            slotNodes[position] !== undefined ? [slotNodes[position]] : undefined,
            { index: position },
          ),
        );
      }
      items.push(renderPart(handle, "spacer", { key: "spacer" }));
      return renderPart(handle, "root", host, items);
    };
  },
});

/** Props for `Waterfall`. */
export type WaterfallProps = InstanceType<typeof Waterfall>["$props"];
