// The Vue adapter for `MentionMenu`: the primitive owns
// the trigger detection, the filtering and the insert; core's caret panel
// positions the popup at the caret; Vue owns the field's controlled text, the
// commit/focus tokens, and the rows.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount } from "vue";
import type { PropType } from "vue";
import { mentionMenuPrimitive } from "@bevelo/core";
import type { PrimitiveMentionMenuApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import type { VNodeChild } from "vue";
import { vueOptions } from "./options";

const schema = vueOptions(mentionMenuPrimitive, {
  modelValue: ["text", "onTextChange"],
  text: ["text", "onTextChange"],
});

const EMPTY_ITEMS: readonly never[] = [];
const noop = (): void => {};

export const MentionMenu = defineComponent({
  name: "MentionMenu",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
    /** Receives the primitive's `api` (`isOpen`, `text`, `focus`, ...) while mounted. */
    controller: { type: Object as PropType<{ api?: PrimitiveMentionMenuApi }>, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(mentionMenuPrimitive, schema.bind(props, () => ({
      items: props.items ?? EMPTY_ITEMS,
    })));
    const primitiveApi = handle.api as unknown as PrimitiveMentionMenuApi;
    if (props.controller !== undefined) props.controller.api = primitiveApi;
    onBeforeUnmount(() => {
      if (props.controller !== undefined) delete props.controller.api;
    });
    expose({ api: primitiveApi });
    const api = handle.api as unknown as {
      entries(): readonly { item: { id: string; label: string; description?: string; icon?: never } }[];
      sections(): readonly { group?: string; options: readonly { index: number }[] }[];
    };

    return () => {
      void handle.revision.value;
      const fieldPart = renderPart(handle, "input", {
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
            return null;
          }
          const address = { index: option.index };
          const item = entry.item;
          const icon = item.icon === undefined
            ? null
            : renderPart(handle, "icon", { key: "icon" },
                descriptionNodes([item.icon]), address);
          const labelNode = renderPart(handle, "label", { key: "label" }, item.label, address);
          const hint = renderPart(handle, "hint", { key: "hint" }, item.description ?? "", address);
          return renderPart(handle, "item", { key: "item:" + item.id },
            [h(Fragment, null, [icon, labelNode, hint])], address);
        });
        const address = { index: sectionIndex };
        const separator = renderPart(handle, "separator", { key: "sep" }, undefined, address);
        if (section.group === undefined) {
          return h(Fragment, { key: "section:" + sectionIndex }, [separator, ...(rows)]);
        }
        const groupLabel = renderPart(handle, "group-label", { key: "group-label" },
          section.group, address);
        const grouped = renderPart(handle, "group", { key: "group" },
          [h(Fragment, null, [groupLabel, ...(rows)])], address);
        return h(Fragment, { key: "section:" + sectionIndex }, [separator, grouped]);
      });

      const statusPart = renderPart(handle, "status", { key: "status" },
        props.status === "" ? undefined : props.status);
      const emptyPart = renderPart(handle, "empty", { key: "empty" }, "No matches");
      const listPart = renderPart(handle, "list", { key: "list" }, listRows);
      const panelPart = renderPart(handle, "panel", {
        key: "panel",
      }, [h(Fragment, null, [statusPart, emptyPart, listPart])], { portal: true });

      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [
        h(Fragment, null, [fieldPart, panelPart]),
      ]);
    };
  },
});

/** Props for `MentionMenu`. */
export type MentionMenuProps = InstanceType<typeof MentionMenu>["$props"];
