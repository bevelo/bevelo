// The Vue adapter for `MentionMenu` on the headless path: the primitive owns
// the trigger detection, the filtering and the insert; core's caret panel
// positions the popup at the caret; Vue owns the field's controlled text, the
// commit/focus tokens, and the rows.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { mentionMenuPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import type { VNodeChild } from "vue";

const EMPTY_ITEMS: readonly never[] = [];
const noop = (): void => {};

export const MentionMenu = defineComponent({
  name: "MentionMenu",
  inheritAttrs: false,
  props: {
    text: { type: String, required: false },
    defaultText: { type: String, default: "" },
    trigger: { type: String, default: "@" },
    items: { type: Array, required: false },
    filter: { type: Function, required: false },
    insert: { type: Function, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    placeholder: { type: String, default: "" },
    field: { type: String, default: "textarea" },
    status: { type: String, default: "" },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(mentionMenuPrimitive, () => ({
      defaultText: props.defaultText,
      trigger: props.trigger,
      items: props.items ?? EMPTY_ITEMS,
      disabled: props.disabled,
      label: props.label,
      placeholder: props.placeholder,
      field: props.field,
      status: props.status,
      text: props.text,
      id: props.id,
      onTextChange: attrs["onTextChange"],
      onSelect: attrs["onSelect"],
      filter: props.filter,
      insert: props.insert,
      onOpenChange: attrs["onOpenChange"],
    }));
    const api = handle.api as unknown as {
      entries(): readonly { item: { id: string; label: string; description?: string; icon?: never } }[];
      sections(): readonly { group?: string; options: readonly { index: number }[] }[];
    };

    return () => {
      void handle.revision.value;
      const fieldPart = renderPart(handle as never, "input", {
        key: "input",
        onChange: noop,
        tag: props.field === "input" ? "input" : "textarea",
      });

      const entries = api.entries();
      const sections = api.sections();
      const listRows: VNodeChild[] = sections.map((section, sectionIndex) => {
        const rows: VNodeChild[] = section.options.map((option) => {
          const entry = entries[option.index];
          if (entry === undefined) {
            return null as never;
          }
          const address = { index: option.index };
          const item = entry.item;
          const icon = item.icon === undefined
            ? null
            : renderPart(handle as never, "icon", { key: "icon" },
                descriptionNodes([item.icon as never]) as never, address);
          const labelNode = renderPart(handle as never, "label", { key: "label" }, item.label, address);
          const hint = renderPart(handle as never, "hint", { key: "hint" }, item.description ?? "", address);
          return renderPart(handle as never, "item", { key: "item:" + item.id },
            [h(Fragment, null, [icon, labelNode, hint] as never)], address) as never;
        });
        const address = { index: sectionIndex };
        const separator = renderPart(handle as never, "separator", { key: "sep" }, undefined, address);
        if (section.group === undefined) {
          return h(Fragment, { key: "section:" + sectionIndex }, [separator, ...(rows as never[])] as never);
        }
        const groupLabel = renderPart(handle as never, "group-label", { key: "group-label" },
          section.group, address);
        const grouped = renderPart(handle as never, "group", { key: "group" },
          [h(Fragment, null, [groupLabel, ...(rows as never[])] as never)], address);
        return h(Fragment, { key: "section:" + sectionIndex }, [separator, grouped] as never);
      });

      const statusPart = renderPart(handle as never, "status", { key: "status" },
        props.status === "" ? undefined : props.status);
      const emptyPart = renderPart(handle as never, "empty", { key: "empty" }, "No matches");
      const listPart = renderPart(handle as never, "list", { key: "list" }, listRows as never);
      const panelPart = renderPart(handle as never, "panel", {
        key: "panel",
      }, [h(Fragment, null, [statusPart, emptyPart, listPart] as never)], { portal: true });

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onTextChange" || key === "onSelect" || key === "onOpenChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [fieldPart, panelPart] as never),
      ]);
    };
  },
});

/** Props for `MentionMenu`. */
export type MentionMenuProps = InstanceType<typeof MentionMenu>["$props"];
