// The Vue adapter for `Sortable` on the headless path: the strict primitive
// owns the drag machine; the root slot's binding owns measurement, DOM effects,
// focus and timers; Vue owns the rows. A facade over the strict composition:
// flat `items`/`onReorder` in, strict parts out — the legacy public API shape
// on the strict implementation.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { SortableItem } from "@bevelo/core";
import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(sortableStrictPrimitive, {
  modelValue: ["items", "onSortChange"],
  items: ["items", "onSortChange"],
  selectedIds: ["selectedIds", "onSelectionChange"],
});

export const Sortable = defineComponent({
  name: "Sortable",
  inheritAttrs: false,
  props: {
    ...schema.props,
    items: { type: Array, required: false },
    orientation: { type: String, required: false },
    activationDistance: { type: Number, required: false },
    disabled: { type: Boolean, required: false },
    label: { type: String, required: false },
    id: { type: String, required: false },
    keyboardInstructions: { type: String, required: false },
    animateGaps: { type: Boolean, required: false },
    gapDurationMs: { type: Number, required: false },
    reducedMotion: { type: Boolean, required: false, default: undefined },
    autoScroll: { type: [Boolean, Object], required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const ids = (): string[] => ((props.items as readonly SortableItem[] | undefined) ?? []).map((item) => item.id);
    const handle = usePrimitive(sortableStrictPrimitive, schema.bind(props, () => ({
      items: ids(),
    })));

    return () => {
      void handle.revision.value;
      const rows = (props.items as readonly SortableItem[] | undefined) ?? [];
      const items = rows.map((item, index) =>
        renderPart(handle, "item", { key: item.id }, item.label, { index }),
      );
      const instructions = renderPart(handle, "instructions", { key: "instructions" });
      const announcer = renderPart(handle, "announcer", { key: "announcer" });

      const host: Record<string, unknown> = {
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [
        h(Fragment, null, [instructions, announcer, ...(items as never[])] as never),
      ]);
    };
  },
});

/** Props for `Sortable`. */
export type SortableProps = InstanceType<typeof Sortable>["$props"];
