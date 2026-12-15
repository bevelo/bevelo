// The Vue adapter for `Sortable`: the strict primitive
// owns the drag machine; the root slot's binding owns measurement, DOM effects,
// focus and timers; Vue owns the rows. A facade over the strict composition:
// labelled `items` in, strict parts out.
//
// `v-model` is the item list in its committed order; `reorder` (and the
// primitive's `sortChange`) report the new id order. `v-model:selectedIds` is
// the multi-selection. The `item` slot renders a row's content.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import type { AttrValue, PrimitiveSortableStrictItemPartState, SortableItem } from "@bevelo/core";
import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import type { PrimitiveSortableStrictCommit } from "@bevelo/core/primitives/sortable-strict";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(sortableStrictPrimitive, {
  selectedIds: ["selectedIds", "onSelectionChange"],
});

const NO_ITEMS: readonly SortableItem[] = [];

/** One row part's state, as the `item` slot sees it. */
export type SortableRowState = Omit<PrimitiveSortableStrictItemPartState, "id"> & { readonly id: string };

/** The generated row element's class, fixed or derived from its item. */
export type SortableItemClassName<Item extends SortableItem = SortableItem> =
  | string
  | ((item: Item) => string | undefined);

/** Props the `item` slot receives. */
export interface SortableItemSlotProps {
  readonly item: SortableItem & { readonly [key: string]: unknown };
  readonly index: number;
  readonly state: SortableRowState;
  readonly handleProps: Readonly<Record<string, AttrValue>>;
}

/** Items in the order `ids` names; ids the list does not know are skipped. */
function inOrder(items: readonly SortableItem[], ids: readonly string[]): SortableItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.flatMap((id) => {
    const item = byId.get(id);
    return item === undefined ? [] : [item];
  });
}

export const Sortable = defineComponent({
  name: "Sortable",
  inheritAttrs: false,
  props: {
    ...schema.props,
    /** The rows; extra fields are visible to the item slot. */
    items: { type: Array as PropType<readonly SortableItem[]>, required: false },
    /** The rows, bound with `v-model`. */
    modelValue: { type: Array as PropType<readonly SortableItem[]>, required: false },
    /** The generated row element's class. */
    itemClassName: { type: [String, Function] as PropType<SortableItemClassName>, required: false },
  },
  emits: {
    ...schema.emits,
    /** The committed id order after a drag or a keyboard move. */
    reorder: (_ids: string[], _activeIds: readonly string[]) => true,
    "update:modelValue": (_items: SortableItem[]) => true,
  },
  slots: Object as SlotsType<{
    item?: (props: SortableItemSlotProps) => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit }) {
    const rows = (): readonly SortableItem[] => props.modelValue ?? props.items ?? NO_ITEMS;
    const handle = usePrimitive(
      sortableStrictPrimitive,
      schema.bind(props, () => ({
        items: rows().map((item) => item.id),
        itemLabel: (id: string) =>
          (props.itemLabel as ((value: string) => string) | undefined)?.(id) ??
          rows().find((item) => item.id === id)?.label ??
          id,
        onSortCommit: (change: PrimitiveSortableStrictCommit) => {
          emit("sortCommit", change);
          emit("reorder", change.ids, change.activeIds);
          emit("update:modelValue", inOrder(rows(), change.ids));
        },
      })),
    );

    return () => {
      void handle.revision.value;
      const items = rows().map((item, index) => {
        const itemPart = handle.part("item", { id: item.id });
        const handleProps = handle.part("handle", { id: item.id })?.attrs ?? {};
        const itemClass = typeof props.itemClassName === "function" ? props.itemClassName(item) : props.itemClassName;
        return renderPart(
          handle,
          "item",
          { key: item.id, ...(itemClass === undefined ? {} : { class: itemClass }) },
          slots.item !== undefined && itemPart !== undefined
            ? slots.item({
                item: item as SortableItem & { readonly [key: string]: unknown },
                index,
                state: itemPart.state as unknown as SortableRowState,
                handleProps,
              })
            : item.label,
          { id: item.id },
        );
      });
      const instructionsText = (handle.part("instructions")?.state as { text?: unknown } | undefined)?.text;
      const instructions = renderPart(
        handle,
        "instructions",
        { key: "instructions" },
        typeof instructionsText === "string" ? instructionsText : undefined,
      );
      const announcer = renderPart(handle, "announcer", { key: "announcer" });
      return renderPart(handle, "root", { ...attrs }, [h(Fragment, null, [instructions, announcer, ...items])]);
    };
  },
});

/** Props for `Sortable`. */
export type SortableProps = InstanceType<typeof Sortable>["$props"];
