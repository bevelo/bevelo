// A spinner: an indeterminate wait, announced once.
//
// A spinner says one thing — "busy" — and says it as a polite status, because a
// wait announced assertively interrupts the reader for a state that owns no
// information. As a live region it carries its accessible name, so the words that
// matter are the label, not the ring.
//
// "decorative" exists for the composition case: a loader draws a spinner beside
// its own label and must not announce the same wait twice. The rejected
// alternative is two components — a decorative ring and a status spinner — that
// differ in one attribute.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

export const spinner = defineComponent({
  name: "spinner",
  props: {
    size: prop.choice(["sm", "md", "lg"] as const, "md"),
    /** The accessible name; empty makes a decorative ring. */
    label: prop.text("Loading"),
    /** Renders the ring with no announcement, for a loader that already speaks. */
    decorative: prop.boolean(false),
  },
  setup({ props }) {
    return {
      view() {
        const p = props();
        const decorative = p.decorative || p.label === "";
        const ring: Description = {
          tag: "span",
          attrs: { "data-slot": "spinner-ring", "data-part": "ring", "aria-hidden": "true" },
        };
        return {
          tag: "span",
          attrs: {
            "data-slot": "spinner",
            "data-size": p.size,
            "data-decorative": decorative ? "" : undefined,
            // Neither role nor name on a decorative ring: role=status would
            // announce a second wait beside the loader's own.
            role: decorative ? undefined : "status",
            "aria-label": decorative ? undefined : p.label,
            "aria-hidden": decorative ? "true" : undefined,
          },
          children: [ring],
        };
      },
    };
  },
});
