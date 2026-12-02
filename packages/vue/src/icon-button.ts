// The Vue adapter for `IconButton` on the headless path: shares press
// semantics with button and wraps the icon glyph in the stylesheet's
// display:contents shell.
//
// @experimental: the primitive is new; the shape may change in any minor
// release.

import { defineComponent, h, Fragment, onBeforeUnmount } from "vue";
import { iconButtonPrimitive } from "@bevelo/core/primitives/button";
import type { Child, PressDetails } from "@bevelo/core";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(iconButtonPrimitive);

export const IconButton = defineComponent({
  name: "IconButton",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, required: false },
    size: { type: String, required: false },
    variant: { type: String, required: false },
    active: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, required: false, default: undefined },
    type: { type: String, required: false },
    children: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, emit }) {
    let disposed = false;
    onBeforeUnmount(() => {
      disposed = true;
    });

    const handle = usePrimitive(iconButtonPrimitive, schema.bind(props, () => ({
      onClick: (event: unknown, details: unknown) => {
        if (disposed) return;
        const native = typeof Event !== "undefined" && event instanceof Event ? event : undefined;
        const press = { ...(details as PressDetails), event: native };
        emit("click", native, press);
        emit("press", native, press);
      },
    })));

    return () => {
      void handle.revision.value;
      const described = isDescriptionList(props.children) ? (props.children as readonly Child[]) : undefined;
      const content = renderPart(
        handle,
        "content",
        { key: "content" },
        described === undefined ? (slots.default?.()) : undefined,
      );
      const buttonChildren =
        described === undefined
          ? [content]
          : [content, h(Fragment, { key: "desc" }, descriptionNodes(described))];
      const button = renderPart(handle, "button", { key: "button" }, buttonChildren);
      const host = renderPart(handle, "host", { key: "host" }, button);
      return renderPart(handle, "root", { ...attrs }, host);
    };
  },
});

/** Props for `IconButton`. */
export type IconButtonProps = InstanceType<typeof IconButton>["$props"];
