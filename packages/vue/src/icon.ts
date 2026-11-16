// An icon as a Vue node: the icon set is description data, and Vue can put a
// serialised description into an element with `innerHTML`.
//
// The markup is the set's own static data (never host or user text), which is why
// writing it as HTML is safe here.
//
// @stable — follows semver.
import { icon } from "@ui-kit/icons";
import type { IconName, IconOptions } from "@ui-kit/icons";
import { toMarkup } from "@ui-kit/core";
import { defineComponent, h } from "vue";

export interface IconProps extends Omit<IconOptions, "label"> {
  name: IconName;
  /** A label turns the icon into an image with a name; without one it is decorative. */
  label?: string;
  class?: string;
}

export const Icon = defineComponent({
  name: "Icon",
  inheritAttrs: false,
  props: {
    name: { type: String, required: true },
    size: { type: Number, default: undefined },
    strokeWidth: { type: Number, default: undefined },
    label: { type: String, default: undefined },
    class: { type: String, default: undefined },
  },
  setup(props) {
    return () => {
      const description = icon(props.name as IconName, {
        ...(props.size === undefined ? {} : { size: props.size }),
        ...(props.strokeWidth === undefined ? {} : { strokeWidth: props.strokeWidth }),
        ...(props.label === undefined ? {} : { label: props.label }),
      });
      return h("span", {
        "data-icon": props.name,
        class: props.class,
        style: { display: "inline-flex", lineHeight: 0 },
        innerHTML: toMarkup(description),
      });
    };
  },
});
