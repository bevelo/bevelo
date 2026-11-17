// A separator: a layout line whose only decisions are its orientation, whether
// it carries meaning, and its accessible name.
//
// Decorative and semantic separators are different things, not a flag on one
// thing: a decorative line is removed from the accessibility tree entirely
// (role=none and no ARIA), while a semantic one is exposed as a separator and
// needs a name when it is not obvious from context.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";

export type SeparatorOrientation = "horizontal" | "vertical";

export const separator = defineComponent({
  name: "separator",
  props: {
    orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
    /** A line that is only decoration: no role, no ARIA. Defaults to semantic. */
    decorative: prop.boolean(false),
    /** The accessible name of a semantic separator. Ignored when decorative. */
    label: prop.text(""),
  },
  setup({ props }) {
    return {
      view() {
        const p = props();
        const decorative = p.decorative;
        return {
          tag: "div",
          attrs: {
            role: decorative ? "none" : "separator",
            "data-slot": "separator",
            "data-part": "separator",
            // A decorative separator carries no ARIA at all: aria-orientation
            // would announce a role the element does not have.
            "aria-orientation": decorative ? undefined : p.orientation,
            "aria-label": decorative || p.label === "" ? undefined : p.label,
            "data-orientation": p.orientation,
            "data-decorative": decorative ? "" : undefined,
            "data-label": !decorative && p.label !== "" ? p.label : undefined,
          },
        };
      },
    };
  },
});
