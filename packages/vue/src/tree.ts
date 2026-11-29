// The Vue adapter for `Tree` on the headless path: the primitive owns the
// expansion machine, the visible run and the cursor; Vue owns the rows and
// the focus orchestration (keys move the cursor, focus follows it).
//
// @stable — follows semver.

import { defineComponent, ref, h, Fragment } from "vue";
import { treePrimitive } from "@ui-kit/core/primitives/tree";
import type { TreeItem } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

const INDICATOR = "▸";
const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_IDS: readonly string[] = [];

export const Tree = defineComponent({
  name: "Tree",
  inheritAttrs: false,
  props: {
    items: { type: Array, required: false },
    expanded: { type: Array, required: false },
    defaultExpanded: { type: Array, required: false },
    selected: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    indent: { type: Number, default: 16 },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(treePrimitive, () => ({
      items: (props.items as readonly TreeItem[] | undefined) ?? EMPTY_ITEMS,
      expanded: props.expanded as readonly string[] | undefined,
      defaultExpanded: (props.defaultExpanded as readonly string[] | undefined) ?? EMPTY_IDS,
      selected: props.selected,
      disabled: props.disabled,
      label: props.label,
      indent: props.indent,
      onChange: attrs["onChange"],
      onExpandedChange: attrs["onExpandedChange"],
      onSelect: attrs["onSelect"],
    }));
    const api = handle.api as { visibleIds(): readonly string[] };

    const root = ref<HTMLElement | null>(null);

    // The primitive moved the cursor; focus its row. Found by data attribute
    // because Vue may not have re-rendered the rows' tabindex yet.
    const focusMovingRow = (event: KeyboardEvent): void => {
      if (!event.defaultPrevented) return;
      const id = (handle.instance as { get(): { focused?: string } }).get().focused;
      if (id === undefined) return;
      const node = root.value;
      if (node === null) return;
      for (const candidate of node.querySelectorAll<HTMLElement>("[data-id]")) {
        if (candidate.getAttribute("data-id") === id) {
          candidate.focus();
          return;
        }
      }
    };

    return () => {
      void handle.revision.value;
      const rowIds = api.visibleIds();
      const rows = rowIds.map((id, index) => {
        const address = { index };
        const indicator = renderPart(handle as never, "indicator", { key: `${id}-indicator` }, INDICATOR, address);
        const labelPart = handle.part("label", address);
        const labelState = (labelPart?.state ?? {}) as { label?: string };
        const label = renderPart(handle as never, "label", { key: `${id}-label` }, labelState.label ?? "", address);
        return renderPart(
          handle as never,
          "row",
          {
            key: id,
            onClick: (event: { currentTarget: HTMLElement }) => {
              if ((handle.instance as { get(): { focused?: string } }).get().focused !== id) return;
              event.currentTarget.focus();
            },
          },
          [h(Fragment, null, [indicator, label] as never)],
          address,
        );
      });
      const host: Record<string, unknown> = {
        ref: (node: unknown) => {
          root.value = node as HTMLElement | null;
        },
        onKeydown: focusMovingRow,
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onExpandedChange" || key === "onSelect" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, rows as never);
    };
  },
});

/** Props for `Tree`. */
export type TreeProps = InstanceType<typeof Tree>["$props"];
