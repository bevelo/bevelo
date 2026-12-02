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

const ICON_BUTTON_STRIP = ["onClick", "onPress"] as const;

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

export const IconButton = defineComponent({
  name: "IconButton",
  inheritAttrs: false,
  props: {
    label: { type: String, required: false },
    size: { type: String, required: false },
    variant: { type: String, required: false },
    active: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, required: false, default: undefined },
    type: { type: String, required: false },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    let disposed = false;
    onBeforeUnmount(() => {
      disposed = true;
    });

    const handle = usePrimitive(iconButtonPrimitive, () => ({
      label: props.label,
      disabled: props.disabled,
      size: props.size,
      variant: props.variant,
      active: props.active,
      type: props.type,
      onClick: (event: unknown, details: unknown) => {
        if (disposed) return;
        const handler = (attrs["onClick"] ?? attrs["onPress"]) as
          | ((ev: Event | undefined, d: { readonly event: Event | undefined; readonly source: PressDetails["source"] }) => unknown)
          | undefined;
        if (handler === undefined) return;
        const native = typeof Event !== "undefined" && event instanceof Event ? event : undefined;
        return handler(native, { ...(details as PressDetails), event: native });
      },
    }));

    return () => {
      void handle.revision.value;
      const described = isDescriptionList(props.children) ? (props.children as readonly Child[]) : undefined;
      const content = renderPart(
        handle as never,
        "content",
        { key: "content" },
        described === undefined ? (slots.default?.() as never) : undefined,
      );
      const buttonChildren =
        described === undefined
          ? [content]
          : [content, h(Fragment, { key: "desc" }, descriptionNodes(described) as never)];
      const button = renderPart(handle as never, "button", { key: "button" }, buttonChildren as never);
      const host = renderPart(handle as never, "host", { key: "host" }, button);
      return renderPart(handle as never, "root", stripOwnedAttrs(attrs, ICON_BUTTON_STRIP), host);
    };
  },
});

/** Props for `IconButton`. */
export type IconButtonProps = InstanceType<typeof IconButton>["$props"];
