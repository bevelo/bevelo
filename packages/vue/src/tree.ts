// The Vue adapter for `Tree`: the primitive owns the visible run, the cursor
// and the keyboard; Vue owns the rows, the expanded, selected and checked
// lists the host leaves uncontrolled, and the async child loads.
//
// The adapter always hands the primitive an `expanded` list, its own copy
// while the host does not control it, so the imperative api (`expandAll`,
// `collapseAll`, `reveal`) can rewrite expansion without replaying presses.
//
// `v-model` (or `v-model:expanded`) is the expanded ids; `v-model:selected` is
// the selection (an id, or a list in `mode="multiple"`); `v-model:checked` is
// the checked ids when `checkboxes` renders a checkbox per row. The `row` slot
// replaces a row's content and `indicator` the branch glyph; both receive the
// row's flags, including `loading` and `failed` while `loadChildren` runs. The
// component exposes `api` through a template ref.
//
// @stable — follows semver.

import { computed, defineComponent, h, onBeforeUnmount, ref } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import { initialTreeExpanded, treePrimitive } from "@bevelo/core/primitives/tree";
import type { PrimitiveTreeApi } from "@bevelo/core/primitives/tree";
import {
  toggleTreeId,
  treeAncestorIds,
  treeBranchIds,
  treeFromPaths,
  treeOpenedIds,
  treeSelectionIds,
  treeSelectStep,
} from "@bevelo/core";
import type { TreeItem, TreeSelectionMode } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_IDS: readonly string[] = [];

const schema = vueOptions(treePrimitive, {
  modelValue: ["expanded", "onChange"],
  expanded: ["expanded", "onChange"],
  selected: ["selected", "onSelect"],
});

/** What `action` reports beside the row's id. */
export interface TreeActionDetails {
  readonly event?: Event | undefined;
}

/** Loads a branch's children when it opens; a rejection marks the branch failed. */
export type TreeLoadChildren = (
  id: string,
  details: { readonly signal: AbortSignal },
) => Promise<void> | void;

/** The api a template ref reaches as `api`. */
export type TreeApi = PrimitiveTreeApi & {
  /** Expands every branch, reported through `change`. */
  expandAll(): void;
  /** Collapses every branch, reported through `change`. */
  collapseAll(): void;
  /** Replaces the selection; a single id is also reported through `select`. */
  setValue(value: string | readonly string[] | null): void;
  /** Expands the ancestors of a row and moves the cursor to it. */
  reveal(id: string): void;
};

/** What the `row` and `indicator` slots receive. */
export interface TreeRowSlotProps {
  readonly item: TreeItem;
  /** 1 for a root row, 2 for its children, and so on. */
  readonly level: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly disabled: boolean;
  readonly selected: boolean;
  readonly checked: boolean;
  /** `loadChildren` is running for this branch. */
  readonly loading: boolean;
  /** The last `loadChildren` for this branch rejected. */
  readonly failed: boolean;
}

interface RowState {
  readonly level?: number;
  readonly label?: string;
  readonly hasChildren?: boolean;
  readonly expanded?: boolean;
  readonly disabled?: boolean;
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
    /** Slash-separated paths turned into the tree when `items` is left out. */
    paths: { type: Array as PropType<readonly string[]>, required: false },
    /** The host's selection: an id, or a list in `mode="multiple"`. */
    selected: { type: [String, Array] as PropType<string | readonly string[]>, default: undefined },
    /** The selection while the host does not control `selected`. */
    defaultValue: { type: [String, Array] as PropType<string | readonly string[]>, default: undefined },
    /** How a row press changes the selection. */
    mode: { type: String as PropType<TreeSelectionMode>, default: "single" },
    /** Loads a branch's children each time it opens. */
    loadChildren: { type: Function as PropType<TreeLoadChildren>, required: false },
    /** Renders a checkbox in every row. */
    checkboxes: { type: Boolean, default: false },
    /** The host's checked ids. */
    checked: { type: Array as PropType<readonly string[]>, default: undefined },
    /** The checked ids while the host does not control `checked`. */
    defaultChecked: { type: Array as PropType<readonly string[]>, default: undefined },
    /** The glyph a branch row shows; the `indicator` slot replaces it per row. */
    indicator: { type: String, default: "▸" },
  },
  emits: {
    ...schema.emits,
    "update:selected": (_value: string | string[]) => true,
    action: (_id: string, _details: TreeActionDetails) => true,
    checkedChange: (_ids: string[]) => true,
    "update:checked": (_ids: string[]) => true,
  },
  slots: Object as SlotsType<{
    row?: (props: TreeRowSlotProps) => VNodeChild;
    indicator?: (props: TreeRowSlotProps) => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit, expose }) {
    const items = computed<readonly TreeItem[]>(() =>
      props.items ?? (props.paths === undefined ? EMPTY_ITEMS : treeFromPaths(props.paths)),
    );
    const byId = computed(() => indexItems(items.value));

    const ownExpanded = ref<readonly string[]>(
      initialTreeExpanded(items.value, props.defaultExpanded ?? EMPTY_IDS),
    );
    const hostExpanded = (): readonly string[] | undefined => props.modelValue ?? props.expanded;
    const expanded = (): readonly string[] => hostExpanded() ?? ownExpanded.value;

    const ownSelected = ref<readonly string[]>(treeSelectionIds(props.defaultValue));
    const selected = computed<readonly string[]>(() =>
      props.selected === undefined ? ownSelected.value : treeSelectionIds(props.selected),
    );

    const ownChecked = ref<readonly string[]>(props.defaultChecked ?? EMPTY_IDS);
    const checked = (): readonly string[] => props.checked ?? ownChecked.value;

    const loading = ref<readonly string[]>(EMPTY_IDS);
    const failed = ref<readonly string[]>(EMPTY_IDS);
    const loads = new Set<AbortController>();
    onBeforeUnmount(() => {
      for (const controller of loads) controller.abort();
    });

    const load = (id: string): void => {
      const loader = props.loadChildren;
      if (loader === undefined) return;
      loading.value = loading.value.includes(id) ? loading.value : [...loading.value, id];
      failed.value = failed.value.filter((entry) => entry !== id);
      const controller = new AbortController();
      loads.add(controller);
      const settle = (ok: boolean): void => {
        loads.delete(controller);
        loading.value = loading.value.filter((entry) => entry !== id);
        if (!ok && !failed.value.includes(id)) failed.value = [...failed.value, id];
      };
      new Promise<void>((resolve) => resolve(loader(id, { signal: controller.signal }))).then(
        () => settle(true),
        () => settle(false),
      );
    };

    const commitExpanded = (next: string[], loadOpened: boolean): void => {
      const previous = expanded();
      if (hostExpanded() === undefined) ownExpanded.value = next;
      emit("update:modelValue", next);
      emit("update:expanded", next);
      emit("change", next);
      if (loadOpened) for (const id of treeOpenedIds(previous, next)) load(id);
    };

    const commitSelected = (next: readonly string[]): void => {
      if (props.selected === undefined) ownSelected.value = next;
    };

    const press = (id: string): void => {
      const step = treeSelectStep(props.mode, selected.value, id);
      if (step.selected !== undefined) {
        commitSelected(step.selected);
        emit("update:selected", props.mode === "multiple" ? [...step.selected] : id);
      }
      if (step.select) emit("select", id);
      if (step.action) emit("action", id, { event: undefined });
    };

    const toggleChecked = (id: string): void => {
      const next = toggleTreeId(checked(), id);
      if (props.checked === undefined) ownChecked.value = next;
      emit("update:checked", next);
      emit("checkedChange", next);
    };

    const handle = usePrimitive(
      treePrimitive,
      schema.bind(props, () => ({
        items: items.value,
        expanded: expanded(),
        selected: selected.value[0],
        onChange: (next: string[]) => commitExpanded(next, true),
        onSelect: press,
      })),
    );

    const api: TreeApi = {
      ...(handle.api as PrimitiveTreeApi),
      expandAll: () => commitExpanded(treeBranchIds(items.value), false),
      collapseAll: () => commitExpanded([], false),
      setValue: (next) => {
        commitSelected(treeSelectionIds(next));
        if (typeof next === "string") emit("select", next);
      },
      reveal: (id) => {
        const ancestors = treeAncestorIds(items.value, id);
        if (ancestors.length > 0) commitExpanded([...new Set([...expanded(), ...ancestors])], false);
        handle.api.focus(id);
      },
    };
    expose({ api });

    return () => {
      void handle.revision.value;
      const selectedSet = new Set(selected.value);
      const checkedSet = new Set(checked());
      const rows = handle.api.visibleIds().map((id, index) => {
        const address = { index };
        const state = (handle.part("row", address)?.state ?? {}) as RowState;
        const item = byId.value.get(id);
        const isSelected = selectedSet.has(id);
        const isChecked = checkedSet.has(id);
        const isLoading = loading.value.includes(id);
        const isFailed = failed.value.includes(id);
        const isDisabled = state.disabled === true;
        const scope: TreeRowSlotProps | undefined =
          item === undefined
            ? undefined
            : {
                item,
                level: state.level ?? 1,
                hasChildren: state.hasChildren === true,
                expanded: state.expanded === true,
                disabled: isDisabled,
                selected: isSelected,
                checked: isChecked,
                loading: isLoading,
                failed: isFailed,
              };
        const indicatorContent =
          scope !== undefined && slots.indicator !== undefined ? slots.indicator(scope) : props.indicator;
        const indicator = renderPart(
          handle,
          "indicator",
          {
            key: `${id}-indicator`,
            "data-loading": isLoading ? "" : undefined,
            "data-failed": isFailed ? "" : undefined,
          },
          indicatorContent,
          address,
        );
        const checkbox = props.checkboxes
          ? h("input", {
              key: `${id}-checkbox`,
              type: "checkbox",
              "data-slot": "tree-checkbox",
              "data-part": "checkbox",
              "data-checked": isChecked ? "" : undefined,
              "data-disabled": isDisabled ? "" : undefined,
              disabled: isDisabled,
              checked: isChecked,
              style: { appearance: "none", margin: 0 },
              onClick: (event: Event) => event.stopPropagation(),
              onChange: () => {
                if (!isDisabled) toggleChecked(id);
              },
            })
          : null;
        const labelContent =
          scope !== undefined && slots.row !== undefined ? slots.row(scope) : (state.label ?? "");
        const label = renderPart(handle, "label", { key: `${id}-label` }, labelContent, address);
        return renderPart(
          handle,
          "row",
          {
            key: id,
            "aria-selected": isSelected ? "true" : "false",
            "data-selected": isSelected ? "" : undefined,
            "aria-busy": isLoading ? "true" : undefined,
          },
          [indicator, checkbox, label],
          address,
        );
      });
      return renderPart(handle, "root", { ...attrs }, rows);
    };
  },
});

/** Props for `Tree`. */
export type TreeProps = InstanceType<typeof Tree>["$props"];
