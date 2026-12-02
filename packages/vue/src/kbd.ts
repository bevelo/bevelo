// The Vue adapter for `Kbd` on the headless path: the primitive owns the chord
// shape; Vue owns the elements. Children replace the chord form, as documented.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { kbdPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import type { VNodeChild } from "vue";
import { vueOptions } from "./options";

const schema = vueOptions(kbdPrimitive);

export const Kbd = defineComponent({
  name: "Kbd",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, required: false },
    keys: { type: Array, required: false },
    separator: { type: String, required: false },
    size: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(kbdPrimitive, schema.bind(props));
    return () => {
      const state = handle.state as {
        label?: string;
        keys?: readonly string[];
        separator?: string;
      };
      const slotContent = slots.default?.();
      let content: VNodeChild;
      if (slotContent !== undefined && slotContent.length > 0) {
        content = slotContent;
      } else {
        const chordKeys = state.keys ?? [];
        if (chordKeys.length === 0) {
          content = state.label === "" ? undefined : state.label;
        } else {
          const nodes: VNodeChild[] = [];
          const chordSeparator = state.separator ?? "+";
          chordKeys.forEach((key, index) => {
            if (index > 0) {
              nodes.push(renderPart(handle, "separator", { key: "sep-" + String(index) }, chordSeparator, { index }));
            }
            nodes.push(renderPart(handle, "key", { key: "key-" + String(index) }, key, { index }));
          });
          content = nodes;
        }
      }
      return renderPart(handle, "root", { ...attrs }, content);
    };
  },
});

/** Props for `Kbd`. */
export type KbdProps = InstanceType<typeof Kbd>["$props"];
