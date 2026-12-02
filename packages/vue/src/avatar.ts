// The Vue adapter for `Avatar`: the primitive owns the
// image status machine (loading, loaded, broken) and the initials; Vue owns
// the elements. The image part carries the load/error listeners the machine
// reads.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { avatarPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(avatarPrimitive);

export const Avatar = defineComponent({
  name: "Avatar",
  inheritAttrs: false,
  props: {
    ...schema.props,
    src: { type: String, default: "" },
    alt: { type: String, default: "" },
    name: { type: String, default: "" },
    size: { type: String, required: false },
    status: { type: String, required: false },
    loading: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(avatarPrimitive, schema.bind(props));
    return () => {
      const initials = (handle.api as { initials?: string }).initials ?? "";
      // The `fallback` slot replaces the initials, for a two-line fallback or an icon.
      const slotted = slots.fallback?.();
      const image = renderPart(handle, "image", { key: "image" });
      const fallback = renderPart(
        handle,
        "initials",
        { key: "initials" },
        slotted !== undefined && slotted.length > 0 ? slotted : initials,
      );
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [image, fallback]);
    };
  },
});

/** Props for `Avatar`. */
export type AvatarProps = InstanceType<typeof Avatar>["$props"];
