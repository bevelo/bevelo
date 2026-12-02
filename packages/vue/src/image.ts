// The Vue adapter for `Image` on the headless path: the primitive owns the load
// lifecycle, frame attributes, and `load`/`error` listeners; Vue renders the
// frame, `<img>`, and fallback.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent } from "vue";
import { imagePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePrimitive, renderPart } from "./headless";

function present(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== false && value !== "";
}

function contentOf(value: unknown): unknown {
  if (value === undefined) return undefined;
  return isDescriptionList(value) ? descriptionNodes(value as readonly Child[]) : value;
}

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

const IMAGE_STRIP = ["onStatusChange"] as const;

export const Image = defineComponent({
  name: "Image",
  inheritAttrs: false,
  props: {
    src: { type: String, required: false },
    alt: { type: String, required: false },
    width: { type: Number, required: false },
    height: { type: Number, required: false },
    fit: { type: String, required: false },
    loading: { type: Boolean, required: false, default: undefined },
    srcset: { type: String, required: false },
    sizes: { type: String, required: false },
    status: { type: String, required: false },
    fallback: { type: [String, Object, Array], required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(imagePrimitive, () => {
      const options: Record<string, unknown> = {};
      if (props.src !== undefined) options["src"] = props.src;
      if (props.alt !== undefined) options["alt"] = props.alt;
      if (props.width !== undefined) options["width"] = props.width;
      if (props.height !== undefined) options["height"] = props.height;
      if (props.fit !== undefined) options["fit"] = props.fit;
      if (props.loading !== undefined) options["loading"] = props.loading;
      if (props.srcset !== undefined) options["srcset"] = props.srcset;
      if (props.sizes !== undefined) options["sizes"] = props.sizes;
      if (props.status !== undefined) options["status"] = props.status;
      if (attrs["onStatusChange"] !== undefined) options["onStatusChange"] = attrs["onStatusChange"];
      return options;
    });

    const defaults = imagePrimitive.defaults;

    return () => {
      void handle.revision.value;
      const slottedFallback = slots.fallback?.();
      const rawFallback =
        slottedFallback !== undefined && slottedFallback.length > 0 ? slottedFallback : props.fallback;
      const altText = props.alt ?? defaults.alt ?? "";
      const fallbackContent = present(rawFallback)
        ? contentOf(rawFallback)
        : altText === ""
          ? undefined
          : altText;

      const picture = renderPart(handle as never, "image", { key: "image" });
      const fallbackPart = renderPart(handle as never, "fallback", { key: "fallback" }, fallbackContent as never);
      return renderPart(
        handle as never,
        "root",
        stripOwnedAttrs(attrs, IMAGE_STRIP),
        [picture, fallbackPart] as never,
      );
    };
  },
});

/** Props for `Image`. */
export type ImageProps = InstanceType<typeof Image>["$props"];
