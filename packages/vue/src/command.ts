// The Vue adapter for `Command` on the headless path: the primitive owns the
// query, the filtering, the groups and the keyboard contract; core's focus
// layer owns dismissal and focus containment; Vue owns the rows, the count
// text, and the global shortcut registration.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { commandPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import type { VNodeChild } from "vue";

const NO_GROUPS: readonly never[] = [];
const noop = (): void => {};

interface CommandItemRow {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly icon?: never;
}

export const Command = defineComponent({
  name: "Command",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    query: { type: String, required: false },
    placeholder: { type: String, default: "Type a command…" },
    label: { type: String, default: "Command palette" },
    groups: { type: Array, required: false },
    filter: { type: Function, required: false },
    shortcuts: { type: Object, required: false },
    openShortcut: { type: String, default: "" },
    id: { type: String, default: "" },
    idSeed: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(commandPrimitive, () => ({
      open: props.open,
      defaultOpen: props.defaultOpen,
      query: props.query,
      placeholder: props.placeholder,
      label: props.label,
      groups: props.groups ?? NO_GROUPS,
      filter: props.filter,
      shortcuts: props.shortcuts,
      openShortcut: props.openShortcut,
      id: props.id,
      idSeed: props.idSeed,
      onRun: attrs["onRun"],
      onOpenChange: attrs["onOpenChange"],
      onInput: attrs["onInput"],
      onQueryChange: attrs["onQueryChange"],
    }));
    const api = handle.api as unknown as {
      matches(): readonly { group: { id: string; label: string }; items: readonly CommandItemRow[] }[];
      count(): number;
    };

    return () => {
      void handle.revision.value;
      const total = api.count();
      const matched = api.matches();
      const countText =
        total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands";

      const input = renderPart(handle, "input", {
        key: "input",
        onChange: noop,
      });
      const status = renderPart(handle, "status", { key: "status" },
        total > 0 ? countText : null);
      const empty = renderPart(handle, "empty", { key: "empty" }, "No commands found");

      const rows: VNodeChild[] = [];
      matched.forEach((match, groupIndex) => {
        const items: VNodeChild[] = [];
        match.items.forEach((item, itemIndex) => {
          const address = { index: itemIndex, scope: String(groupIndex) };
          const icon = item.icon === undefined
            ? null
            : renderPart(handle, "item-icon", { key: "icon" },
                descriptionNodes(item.icon), address);
          const labelNode = renderPart(handle, "option-label", { key: "label" },
            item.label, address);
          const shortcut = renderPart(handle, "option-shortcut", { key: "shortcut" },
            item.shortcut ?? "", address);
          items.push(renderPart(handle, "option", { key: item.id },
            [h(Fragment, null, [icon, labelNode, shortcut])], address));
        });
        const heading = renderPart(handle, "group-label", { key: "heading" },
          match.group.label, { index: groupIndex });
        rows.push(renderPart(handle, "group", { key: match.group.id },
          [h(Fragment, null, [heading, ...(items as never[])] as never)], { index: groupIndex }) as never);
      });
      const list = renderPart(handle, "list", { key: "list" }, [
        h(Fragment, null, [...(rows as never[]), total === 0 ? empty : null] as never),
      ]);
      const slotContent = slots.default?.();
      const body = h("div", { "data-slot": "panel-content", style: { display: "contents" } }, slotContent);

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onRun" || key === "onOpenChange" || key === "onInput" || key === "onQueryChange") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [
        h(Fragment, null, [input, status, list, body]),
      ], { portal: true });
    };
  },
});

/** Props for `Command`. */
export type CommandProps = InstanceType<typeof Command>["$props"];
