// The Vue adapter for `Avatar` on the headless path: the primitive owns the
// image status machine (loading, loaded, broken) and the initials; Vue owns
// the elements. The image part carries the load/error listeners the machine
// reads.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { avatarPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const Avatar = defineComponent({
  name: "Avatar",
  inheritAttrs: false,
  props: {
    src: { type: String, default: "" },
    alt: { type: String, default: "" },
    name: { type: String, default: "" },
    size: { type: String, required: false },
    status: { type: String, required: false },
    loading: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(avatarPrimitive, () => ({
      src: props.src,
      alt: props.alt,
      name: props.name,
      size: props.size,
      status: props.status,
      loading: props.loading,
      onStatusChange: attrs["onStatusChange"],
    }));
    return () => {
      const initials = (handle.api as { initials?: string }).initials ?? "";
      const image = renderPart(handle as never, "image", { key: "image" });
      const fallback = renderPart(handle as never, "initials", { key: "initials" }, initials);
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onStatusChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [image, fallback]);
    };
  },
});

/** Props for `Avatar`. */
export type AvatarProps = InstanceType<typeof Avatar>["$props"];
