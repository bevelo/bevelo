// The Vue adapter for `Kbd` on the headless path: the primitive owns the chord
// shape; Vue owns the elements. Children replace the chord form, as documented.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { kbdPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import type { VNodeChild } from "vue";

export const Kbd = defineComponent({
  name: "Kbd",
  inheritAttrs: false,
  props: {
    label: { type: String, required: false },
    keys: { type: Array, required: false },
    separator: { type: String, required: false },
    size: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(kbdPrimitive, () => ({
      label: props.label,
      keys: props.keys,
      separator: props.separator,
      size: props.size,
    }));
    return () => {
      const state = handle.state as {
        label?: string;
        keys?: readonly string[];
        separator?: string;
      };
      const slotContent = slots.default?.();
      let content: VNodeChild;
      if (slotContent !== undefined && slotContent.length > 0) {
        content = slotContent as never;
      } else {
        const chordKeys = state.keys ?? [];
        if (chordKeys.length === 0) {
          content = state.label === "" ? undefined : state.label;
        } else {
          const nodes: VNodeChild[] = [];
          const chordSeparator = state.separator ?? "+";
          chordKeys.forEach((key, index) => {
            if (index > 0) {
              nodes.push(renderPart(handle as never, "separator", { key: "sep-" + String(index) }, chordSeparator, { index }));
            }
            nodes.push(renderPart(handle as never, "key", { key: "key-" + String(index) }, key, { index }));
          });
          content = nodes as never;
        }
      }
      return renderPart(handle as never, "root", { ...attrs }, content);
    };
  },
});

/** Props for `Kbd`. */
export type KbdProps = InstanceType<typeof Kbd>["$props"];
