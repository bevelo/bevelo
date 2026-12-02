// The Vue adapter for `Tree` on the headless path: the primitive owns the
// expansion machine, the visible run and the cursor; Vue owns the rows and
// the focus orchestration (keys move the cursor, focus follows it).
//
// `v-model` (or `v-model:expanded`) is the expanded ids; `v-model:selected` is
// the chosen row. The `row` slot replaces a row's content and receives the
// item, its level and its expanded/selected/disabled flags; `indicator` replaces the branch
// glyph.
//
// @stable — follows semver.

import { computed, defineComponent, h, Fragment } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import { treePrimitive } from "@bevelo/core/primitives/tree";
import type { TreeItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const EMPTY_ITEMS: readonly TreeItem[] = [];

const schema = vueOptions(treePrimitive, {
  modelValue: ["expanded", "onChange"],
  expanded: ["expanded", "onChange"],
  selected: ["selected", "onSelect"],
});

/** What the `row` and `indicator` slots receive. */
export interface TreeRowSlotProps {
  readonly item: TreeItem;
  /** 1 for a root row, 2 for its children, and so on. */
  readonly level: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly disabled: boolean;
  readonly selected: boolean;
}

interface RowState {
  readonly id?: string;
  readonly label?: string;
  readonly level?: number;
  readonly hasChildren?: boolean;
  readonly expanded?: boolean;
  readonly disabled?: boolean;
  readonly selected?: boolean;
}

function indexItems(items: readonly TreeItem[], into = new Map<string, TreeItem>()): Map<string, TreeItem> {
  for (const item of items) {
    into.set(item.id, item);
    if (item.children !== undefined) indexItems(item.children, into);
  }
  return into;
}

export const Tree = defineComponent({
  name: "Tree",
  inheritAttrs: false,
  props: {
    ...schema.props,
    items: { type: Array as PropType<readonly TreeItem[]>, required: false },
    /** The glyph a branch row shows; the `indicator` slot replaces it per row. */
    indicator: { type: String, default: "▸" },
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    row?: (props: TreeRowSlotProps) => VNodeChild;
    indicator?: (props: TreeRowSlotProps) => VNodeChild;
  }>,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(
      treePrimitive,
      schema.bind(props, () => ({ items: props.items ?? EMPTY_ITEMS })),
    );
    const byId = computed(() => indexItems(props.items ?? EMPTY_ITEMS));

    return () => {
      void handle.revision.value;
      const rows = handle.api.visibleIds().map((id, index) => {
        const address = { index };
        const state = (handle.part("row", address)?.state ?? {}) as RowState;
        const item = byId.value.get(id);
        const scope: TreeRowSlotProps | undefined =
          item === undefined
            ? undefined
            : {
                item,
                level: state.level ?? 1,
                hasChildren: state.hasChildren === true,
                expanded: state.expanded === true,
                disabled: state.disabled === true,
                selected: state.selected === true,
              };
        const indicatorContent =
          scope !== undefined && slots.indicator !== undefined ? slots.indicator(scope) : props.indicator;
        const indicator = renderPart(handle, "indicator", { key: `${id}-indicator` }, indicatorContent, address);
        const labelContent =
          scope !== undefined && slots.row !== undefined ? slots.row(scope) : (state.label ?? "");
        const label = renderPart(handle, "label", { key: `${id}-label` }, labelContent, address);
        return renderPart(handle, "row", { key: id }, [h(Fragment, null, [indicator, label])], address);
      });
      return renderPart(handle, "root", { ...attrs }, rows);
    };
  },
});

/** Props for `Tree`. */
export type TreeProps = InstanceType<typeof Tree>["$props"];
